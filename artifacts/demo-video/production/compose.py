"""CineInk demo video compositor.

Spec-driven: a timeline of beats (narration lines + shots) is resolved to absolute times, the audio
(Kokoro narration, original synthesized score, SFX, flagship film audio) is mixed in numpy, and frames
are composited with PIL and piped to FFmpeg (libx264 + AAC). Usage:
    python compose.py main|teaser|vertical|evidence [--preview SECONDS] [--draft]
"""
from __future__ import annotations

import json, math, subprocess, sys, time
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
OUT = HERE.parent
FF = r"D:\CINEINK\services\voice\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
FL = Path(r"D:\CINEINK\apps\web\public\demo\flagship")
MEDIA = Path(r"D:\CINEINK\apps\web\public\media\flagship")
VR = Path(r"D:\CINEINK\services\gpu\production\video-run")
CAP = HERE / "captures"; CARDS = HERE / "cards"; PLATES = HERE / "plates"; AUD = HERE / "audio"
P = "panel-proj-the-last-lighthouse-2hve-"
FPS = 30
SR = 48000
XF = 0.5  # crossfade seconds
CANVAS = (19, 19, 17)
LINES = json.loads((AUD / "lines.json").read_text())
NARR = {L["id"]: L for L in json.loads((HERE / "narration.json").read_text(encoding="utf-8"))["lines"]}
CAPS = json.loads((CARDS / "captions.json").read_text(encoding="utf-8"))


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# ----------------------------------------------------------------------------------------- shots
def S(kind, src=None, w=1.0, dur=None, **kw):
    return dict(kind=kind, src=src, w=w, dur=dur, **kw)

art = lambda f, **k: S("art", str(FL / f), **k)
panel = lambda f, **k: S("art", str(FL / (P + f)), **k)
ui = lambda f, **k: S("ui", str(CAP / f"{f}.png"), **k)
plate = lambda f, **k: S("plate", str(PLATES / f"{f}.png"), **k)
title = lambda card, bg, **k: S("title", str(CARDS / f"{card}.png"), bg=bg, **k)
vid = lambda f, t0=0.0, **k: S("video", str(f), t0=t0, **k)
mobile = lambda **k: S("mobile", None, **k)
FILM = MEDIA / "the-last-lighthouse-1080p.mp4"
FILMV = MEDIA / "the-last-lighthouse-vertical.mp4"


def B(lines=(), shots=(), pre=0.45, post=0.45, gap=0.35, minimum=0.0, film=None):
    return dict(lines=list(lines), shots=list(shots), pre=pre, post=post, gap=gap, minimum=minimum, film=film)


# ------------------------------------------------------------------------------------- timelines
def main_spec():
    bg_ext = str(FL / "plate-env-lighthouse-exterior-t1.png")
    bg_night = str(FL / "plate-env-cove-at-night-t1.png")
    bg_lamp = str(FL / "plate-env-lamp-room-t1.png")
    bg_cove = str(FL / "plate-env-blackcomb-cove-t1.png")
    bg_stair = str(FL / "plate-env-cliffside-stair-t1.png")
    cover = str(FL / "cover2-t3.png")
    return [
        # ACT 1 — hook
        dict(act=1, music=0.55, beats=[
            B(["L01", "L02"], pre=2.6, post=1.6, gap=0.9, shots=[
                vid(VR / "env-lighthouse-exterior-seed1147.mp4", w=1.4, label="lbl-cached", z=(1.0, 1.06)),
                panel("s1-p1-t1.png", w=1.0, z=(1.08, 1.18), f0=(0.55, 0.5), f1=(0.45, 0.55)),
                art("expr-char-nell-determined.png", w=0.8, z=(1.0, 1.12), f0=(0.5, 0.35), f1=(0.5, 0.3)),
                art("expr-char-perch-wary.png", w=0.8, z=(1.0, 1.12), f0=(0.5, 0.35), f1=(0.5, 0.3)),
                vid(FILM, t0=57.4, w=1.1, z=(1.0, 1.05)),
            ]),
            B(["L03"], pre=0.2, post=2.2, shots=[title("logo", cover, w=1, sfx="impact")]),
        ]),
        # ACT 2 — problem
        dict(act=2, music=0.4, beats=[
            B(["L04", "L05"], pre=1.3, shots=[
                title("act2", bg_night, dur=2.2, sfx="whoosh"),
                art("plate-env-cove-at-night-t1.png", w=0.7, z=(1.0, 1.1)),
                plate("problem", w=1.6, label="lbl-baseline", z=(1.0, 1.04)),
            ]),
            B(["L06"], shots=[plate("problem", w=1, z=(1.04, 1.12), f1=(0.6, 0.5)), ui("landing-hero", w=1, label="lbl-app", z=(1.0, 1.08))]),
        ]),
        # ACT 3 — words to worlds
        dict(act=3, music=0.5, beats=[
            B(["L07"], pre=1.3, shots=[
                title("act3", bg_cove, dur=2.2, sfx="whoosh"),
                ui("dashboard", w=0.8, label="lbl-app", z=(1.0, 1.1), f1=(0.45, 0.45)),
                ui("landing-s01", w=1.1, z=(1.05, 1.35), f0=(0.5, 0.5), f1=(0.4, 0.55)),
                ui("studio-screenplay", w=1.2, z=(1.0, 1.25), f1=(0.35, 0.45)),
            ]),
            B(["L08"], shots=[ui("studio-screenplay-2", w=1, z=(1.05, 1.2)), ui("studio-production-bible", w=1.2, z=(1.0, 1.25), f1=(0.45, 0.4))]),
        ]),
        # ACT 4 — Character DNA
        dict(act=4, music=0.55, beats=[
            B(["L09"], pre=1.3, shots=[
                title("act4", bg_stair, dur=2.2, sfx="whoosh"),
                ui("studio-character-studio", w=1, label="lbl-app", z=(1.0, 1.3), f1=(0.45, 0.35)),
                plate("dna-nell", w=1, label="lbl-cached", z=(1.0, 1.05)),
            ]),
            B(["L10"], shots=[plate("dna-perch", w=1, z=(1.0, 1.05)), art("anchor-char-nell-t3.png", w=0.8, label="lbl-anchor", z=(1.0, 1.0), f0=(0.5, 0.25), f1=(0.5, 0.2))]),
            B(["L11"], shots=[plate("cont-nell", w=1.1, label="lbl-cached", z=(1.0, 1.05)), plate("cont-perch", w=1, z=(1.0, 1.05))]),
        ]),
        # ACT 5 — visual consistency
        dict(act=5, music=0.45, beats=[
            B(["L12"], pre=1.3, shots=[title("act5", bg_stair, dur=2.2, sfx="whoosh"), plate("compare", w=1, label="lbl-bench", z=(1.0, 1.03))]),
            B(["L13"], shots=[plate("compare", w=0.8, z=(1.03, 1.12), f1=(0.6, 0.6)), title("bench", str(PLATES / "compare.png"), w=1.4)]),
            B(["L14"], shots=[ui("studio-consistency-inspector", w=1, label="lbl-app", z=(1.0, 1.2), f1=(0.55, 0.4)), ui("studio-consistency-inspector-2", w=1, z=(1.0, 1.15))]),
        ]),
        # ACT 6 — publishing
        dict(act=6, music=0.6, beats=[
            B(["L15"], pre=1.3, shots=[
                title("act6", cover, dur=2.2, sfx="whoosh"),
                ui("studio-storyboard", w=1, label="lbl-app", z=(1.0, 1.2), f1=(0.4, 0.45)),
                ui("studio-comic-publisher", w=1, z=(1.0, 1.2), f1=(0.6, 0.5)),
                ui("reader-page-3", w=1.1, z=(1.3, 1.9), f0=(0.5, 0.45), f1=(0.5, 0.35)),
            ]),
            B(["L16"], shots=[ui("reader-page-4", w=0.9, z=(1.2, 1.6), f0=(0.5, 0.5), f1=(0.5, 0.42)), mobile(w=1.1, label="lbl-mobile"), ui("studio-export", w=0.9, z=(1.0, 1.2), f1=(0.4, 0.35))]),
        ]),
        # ACT 7 — comic to cinema
        dict(act=7, music=0.55, beats=[
            B(["L17"], pre=1.3, shots=[title("act7", bg_lamp, dur=2.2, sfx="whoosh"), ui("studio-voice", w=1, label="lbl-app", z=(1.0, 1.2), f1=(0.5, 0.5))]),
            B(["L18"], post=0.3, shots=[ui("studio-motion", w=1, z=(1.0, 1.15)), ui("studio-motion-2", w=1, z=(1.05, 1.3), f1=(0.5, 0.6))]),
            B([], pre=0, post=0, minimum=14.6, film=(46.9, 14.6), shots=[vid(FILM, t0=46.9, w=1, label="lbl-film", film_caps=True)]),
        ]),
        # ACT 8 — built on Vast
        dict(act=8, music=0.5, beats=[
            B(["L19"], pre=1.3, shots=[
                title("act8", bg_ext, dur=2.2, sfx="whoosh"),
                ui("evidence", w=0.9, label="lbl-app", z=(1.0, 1.25), f1=(0.4, 0.35)),
                title("vast", str(CAP / "evidence.png"), w=1.6),
            ]),
            B(["L20"], shots=[title("arch", bg_ext, w=1.1), vid(VR / "s5-p1-seed1147.mp4", w=0.8, label="lbl-clip", z=(1.0, 1.0))]),
        ]),
        # ACT 9 — final showcase
        dict(act=9, music=0.75, beats=[
            B(["L21"], pre=0.4, post=0.6, shots=[
                art("cover2-t3.png", w=1, label="lbl-montage", z=(1.0, 1.1), f0=(0.5, 0.4), f1=(0.5, 0.3), cut=True),
                ui("reader-page-3", w=1, z=(1.2, 1.45), cut=True),
                plate("dna-nell", w=1, z=(1.05, 1.1), cut=True),
                vid(FILM, t0=8.0, w=1, cut=True),
                ui("studio-overview", w=1, z=(1.0, 1.1), cut=True),
                mobile(w=1, cut=True),
                ui("landing-s03", w=1, z=(1.0, 1.1), cut=True),
                ui("studio-export", w=1, z=(1.0, 1.1), cut=True),
            ]),
            B(["L22"], pre=0.6, post=4.2, shots=[title("final", bg_night, w=1, sfx="impact")]),
        ]),
    ]


def teaser_spec():
    cover = str(FL / "cover2-t3.png")
    return [
        dict(act=1, music=0.6, beats=[
            B(["L01", "L02"], pre=1.0, post=0.3, shots=[
                vid(VR / "env-lighthouse-exterior-seed1147.mp4", w=1, label="lbl-cached"),
                panel("s1-p1-t1.png", w=1, z=(1.08, 1.18)),
                art("expr-char-nell-determined.png", w=0.8, z=(1.0, 1.12), f0=(0.5, 0.35)),
                vid(FILM, t0=57.4, w=1),
            ]),
            B(["L03"], pre=0.2, post=1.2, shots=[title("logo", cover, sfx="impact")]),
        ]),
        dict(act=4, music=0.55, beats=[
            B(["L11"], pre=0.4, shots=[plate("dna-nell", w=0.8, label="lbl-cached"), plate("cont-nell", w=1), plate("cont-perch", w=1)]),
            B(["L13"], shots=[plate("compare", w=1, label="lbl-bench"), title("bench", str(PLATES / "compare.png"), w=1)]),
        ]),
        dict(act=6, music=0.6, beats=[
            B(["L16"], shots=[ui("reader-page-3", w=1, label="lbl-app", z=(1.3, 1.8), f1=(0.5, 0.35)), mobile(w=1, label="lbl-mobile")]),
            B([], pre=0, post=0, minimum=9.0, film=(52.4, 9.0), shots=[vid(FILM, t0=52.4, w=1, label="lbl-film", film_caps=True)]),
        ]),
        dict(act=8, music=0.55, beats=[B(["L19"], pre=0.4, shots=[title("vast", str(CAP / "evidence.png"), w=1)])]),
        dict(act=9, music=0.75, beats=[B(["L22"], pre=0.4, post=4.0, shots=[title("final", str(FL / "plate-env-cove-at-night-t1.png"), sfx="impact")])]),
    ]


def vertical_spec():
    cover = str(FL / "cover2-t3.png")
    return [
        dict(act=1, music=0.6, beats=[
            B(["L01", "L02"], pre=1.0, post=0.3, shots=[
                vid(VR / "cover-seed1147.mp4", w=1, label="vlbl-cached"),
                art("expr-char-nell-determined.png", w=0.9, z=(1.0, 1.1), f0=(0.5, 0.4)),
                art("expr-char-perch-wary.png", w=0.9, z=(1.0, 1.1), f0=(0.5, 0.4)),
            ]),
            B(["L03"], pre=0.2, post=1.2, shots=[title("vlogo", cover, sfx="impact")]),
        ]),
        dict(act=4, music=0.55, beats=[
            B(["L11"], pre=0.4, shots=[art("anchor-char-nell-t3.png", w=1, label="vlbl-cached", f0=(0.5, 0.3)), panel("s3-p4-t2.png", w=1), panel("s4-p2-t2.png", w=1), panel("s5-p3-t1-r1.png", w=1)]),
        ]),
        dict(act=6, music=0.6, beats=[
            B(["L16"], shots=[S("phone", str(CAP / "mobile-reader-2.png"), w=1, label="vlbl-mobile"), S("phone", str(CAP / "mobile-reader-3.png"), w=1)]),
            B([], pre=0, post=0, minimum=14.6, film=(46.9, 14.6), shots=[vid(FILMV, t0=46.9, w=1, label="vlbl-film")]),
        ]),
        dict(act=9, music=0.75, beats=[B(["L22"], pre=0.4, post=4.0, shots=[title("vfinal", str(FL / "plate-env-cove-at-night-t1.png"), sfx="impact")])]),
    ]


# ------------------------------------------------------------------------------- resolve timeline
def evidence_spec():
    clips = ["s1-p1", "s5-p1", "s4-p1", "s2-p3", "s2-p4", "cover", "env-lighthouse-exterior", "env-the-last-lighthouse"]
    beats = [B([], minimum=10.0, shots=[title("ev-intro", "canvas", w=1)])]
    for c in clips:
        beats.append(B([], minimum=5.0, shots=[vid(VR / f"{c}-seed1147.mp4", w=1, fit="contain", label=f"ev-{c}", z=(1.0, 1.0), cut=True)]))
    beats += [
        B([], minimum=11.0, shots=[plate("evlog", w=1, z=(1.0, 1.02))]),
        B([], minimum=8.0, shots=[title("ev-smi", "canvas", w=1)]),
        B([], minimum=10.0, shots=[plate("compare", w=1, z=(1.0, 1.02))]),
        B([], minimum=12.0, shots=[ui("evidence", w=1, label="lbl-app", z=(1.0, 1.15), f1=(0.4, 0.3)), ui("evidence-2", w=1, z=(1.0, 1.1))]),
        B([], minimum=79.5, film=(0.0, 79.5), shots=[vid(FILM, t0=0.0, w=1, label="ev-film", z=(1.0, 1.0), cut=True, film_caps=True, label_hold=6)]),
        B([], minimum=6.0, shots=[title("ev-end", "canvas", w=1)]),
    ]
    return [dict(act=0, music=0, beats=beats)]


def resolve(spec):
    shots, lines, films, acts = [], [], [], []
    t = 0.0
    for act in spec:
        a0 = t
        for b in act["beats"]:
            speech = sum(LINES[i]["dur"] for i in b["lines"]) + b["gap"] * max(0, len(b["lines"]) - 1)
            dur = max(b["minimum"], b["pre"] + speech + b["post"]) if b["lines"] else b["minimum"]
            lt = t + b["pre"]
            for i in b["lines"]:
                lines.append(dict(id=i, start=round(lt, 3), dur=LINES[i]["dur"]))
                lt += LINES[i]["dur"] + b["gap"]
            if b["film"]:
                films.append(dict(start=t, src_t0=b["film"][0], dur=b["film"][1]))
            fixed = sum(s["dur"] for s in b["shots"] if s["dur"])
            ws = sum(s["w"] for s in b["shots"] if not s["dur"])
            if fixed > dur - 1.0 * (ws > 0):
                dur = fixed + (2.0 if ws else 0)
            st = t
            for s in b["shots"]:
                d = s["dur"] if s["dur"] else (dur - fixed) * s["w"] / ws
                shots.append({**s, "start": st, "len": d, "act": act["act"]})
                st += d
            t += dur
        acts.append(dict(act=act["act"], start=a0, end=t, music=act["music"]))
    return dict(shots=shots, lines=lines, films=films, acts=acts, duration=t)


# ------------------------------------------------------------------------------------- rendering
class VideoReader:
    def __init__(self, path, t0):
        self.c = av.open(str(path)); self.s = self.c.streams.video[0]
        self.s.thread_type = "AUTO"
        self.t0 = t0; self.gen = self.c.decode(self.s); self.cur = None; self.cur_t = -1; self.nxt = None
        if t0 > 1:
            self.c.seek(int((t0 - 1) / self.s.time_base), stream=self.s, backward=True)
            self.gen = self.c.decode(self.s)

    def at(self, local_t):
        target = self.t0 + local_t
        while True:
            if self.nxt is None:
                try:
                    f = next(self.gen)
                except StopIteration:
                    return self.cur
                self.nxt = (float(f.pts * self.s.time_base), f)
            if self.nxt[0] <= target + 1e-3 or self.cur is None:
                self.cur_t, fr = self.nxt; self.cur = fr.to_image(); self.nxt = None
            else:
                return self.cur


def cover_box(iw, ih, W, H, z, fx, fy):
    s = max(W / iw, H / ih) * z
    cw, ch = W / s, H / s
    cx = min(max(fx * iw, cw / 2), iw - cw / 2); cy = min(max(fy * ih, ch / 2), ih - ch / 2)
    return (max(0.0, cx - cw / 2), max(0.0, cy - ch / 2), min(float(iw), cx + cw / 2), min(float(ih), cy + ch / 2))


def rounded_mask(w, h, r):
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255); return m


_img_cache = {}
def load(path, mode="RGB"):
    k = (path, mode)
    if k not in _img_cache:
        _img_cache[k] = Image.open(path).convert(mode)
    return _img_cache[k]


def blurred_bg(path, W, H, dim=0.32):
    k = ("bg", path, W, H, dim)
    if path == "canvas":
        return Image.new("RGB", (W, H), CANVAS)
    if k not in _img_cache:
        im = load(path)
        bg = im.resize((W, H), Image.BICUBIC, box=cover_box(im.width, im.height, W, H, 1.0, 0.5, 0.5))
        bg = bg.filter(ImageFilter.GaussianBlur(W / 60))
        bg = Image.blend(Image.new("RGB", (W, H), CANVAS), bg, dim)
        _img_cache[k] = bg
    return _img_cache[k]


class Renderer:
    def __init__(self, W, H):
        self.W, self.H = W, H; self.readers = {}; self.prep = {}
        self.vertical = H > W

    def card_geom(self):
        W, H = self.W, self.H
        if self.vertical:
            cw = W - 60; ch = int(cw * 9 / 16); return cw, ch, 30, int(H * 0.36)
        cw = int(W * 0.79); ch = int(cw * 9 / 16); return cw, ch, (W - cw) // 2, int(H * 0.045)

    def prepare(self, i, s):
        if i in self.prep:
            return self.prep[i]
        W, H = self.W, self.H; p = {}
        k = s["kind"]
        if k == "ui":
            cw, ch, x, y = self.card_geom()
            bg = blurred_bg(s.get("bg", str(FL / "plate-env-cove-at-night-t1.png")), W, H, 0.22).copy()
            sh = Image.new("L", (W, H), 0); ImageDraw.Draw(sh).rounded_rectangle((x + 6, y + 18, x + cw + 6, y + ch + 24), 22, fill=170)
            sh = sh.filter(ImageFilter.GaussianBlur(22))
            bg.paste(Image.new("RGB", (W, H), (0, 0, 0)), (0, 0), sh)
            ImageDraw.Draw(bg).rounded_rectangle((x - 2, y - 2, x + cw + 1, y + ch + 1), 20, outline=(70, 66, 58), width=2)
            p.update(bg=bg, mask=rounded_mask(cw, ch, 18), geom=(cw, ch, x, y))
        elif k == "title":
            p["bg"] = blurred_bg(s["bg"], W, H, 0.36)
            card = load(s["src"], "RGBA"); bb = card.getbbox() or (0, 0, 1, 1)
            if (card.width, card.height) != (W, H):
                pass
            p["card"] = card.crop(bb); p["pos"] = bb[:2]
        elif k == "mobile":
            bg = blurred_bg(str(FL / "cover2-t3.png"), W, H, 0.3).copy()
            ph = int(H * 0.86); pw = int(ph * 1170 / 2532)
            n = 3; gap = int(W * 0.03); x0 = (W - (n * pw + (n - 1) * gap)) // 2; y0 = (H - ph) // 2
            for j in range(n):
                im = load(str(CAP / f"mobile-reader-{j + 1}.png")).resize((pw, ph), Image.LANCZOS)
                x = x0 + j * (pw + gap)
                ImageDraw.Draw(bg).rounded_rectangle((x - 7, y0 - 7, x + pw + 6, y0 + ph + 6), 44, fill=(8, 8, 7), outline=(80, 76, 66), width=2)
                bg.paste(im, (x, y0), rounded_mask(pw, ph, 38))
            p["img"] = bg
        elif k == "phone":
            bg = blurred_bg(str(FL / "cover2-t3.png"), W, H, 0.3).copy()
            ph = int(H * 0.80); pw = int(ph * 1170 / 2532); x = (W - pw) // 2; y0 = int(H * 0.06)
            im = load(s["src"]).resize((pw, ph), Image.LANCZOS)
            ImageDraw.Draw(bg).rounded_rectangle((x - 8, y0 - 8, x + pw + 7, y0 + ph + 7), 50, fill=(8, 8, 7), outline=(80, 76, 66), width=3)
            bg.paste(im, (x, y0), rounded_mask(pw, ph, 44)); p["img"] = bg
        elif k == "plate" and self.vertical:
            im = load(s["src"]); bg = blurred_bg(s["src"], W, H, 0.3).copy()
            sc = W / im.width; pi = im.resize((W, int(im.height * sc)), Image.LANCZOS); bg.paste(pi, (0, (H - pi.height) // 2)); p["img"] = bg
        self.prep[i] = p
        return p

    def frame(self, i, s, lt):
        W, H = self.W, self.H; k = s["kind"]; p = self.prepare(i, s)
        u = ease(lt / max(0.01, s["len"] + XF))
        z0, z1 = s.get("z", (1.0, 1.06)); z = z0 + (z1 - z0) * u
        f0 = s.get("f0", (0.5, 0.5)); f1 = s.get("f1", f0)
        fx = f0[0] + (f1[0] - f0[0]) * u; fy = f0[1] + (f1[1] - f0[1]) * u
        if k in ("art", "plate") and "img" not in p:
            im = load(s["src"])
            return im.resize((W, H), Image.BICUBIC, box=cover_box(im.width, im.height, W, H, z, fx, fy))
        if k in ("mobile", "phone", "plate"):
            im = p["img"]
            return im.resize((W, H), Image.BICUBIC, box=cover_box(W, H, W, H, 1 + (z - 1) * 0.5, 0.5, 0.5))
        if k == "ui":
            cw, ch, x, y = p["geom"]; im = load(s["src"])
            # crop a 16:9 window of the screenshot: zoom z around focus
            bw, bh = im.width / z, im.height / z
            cx = min(max(fx * im.width, bw / 2), im.width - bw / 2); cy = min(max(fy * im.height, bh / 2), im.height - bh / 2)
            win = im.resize((cw, ch), Image.BICUBIC, box=(max(0.0, cx - bw / 2), max(0.0, cy - bh / 2), min(float(im.width), cx + bw / 2), min(float(im.height), cy + bh / 2)))
            fr = p["bg"].copy(); fr.paste(win, (x, y), p["mask"]); return fr
        if k == "title":
            fr = p["bg"].copy(); a = ease(lt / 0.9)
            card = p["card"]; dy = int(18 * (1 - a))
            m = card.getchannel("A").point(lambda v, a=a: int(v * a))
            fr.paste(card.convert("RGB"), (p["pos"][0], p["pos"][1] + dy), m); return fr
        if k == "video":
            if i not in self.readers:
                self.readers[i] = VideoReader(s["src"], s.get("t0", 0.0))
            im = self.readers[i].at(lt)
            if s.get("fit") == "contain":
                fr = Image.new("RGB", (W, H), CANVAS); bw, bh = W - 80, H - 250
                sc = min(bw / im.width, bh / im.height); v = im.resize((int(im.width * sc), int(im.height * sc)), Image.LANCZOS)
                fr.paste(v, ((W - v.width) // 2, 24 + (bh - v.height) // 2)); return fr
            return im.resize((W, H), Image.BICUBIC, box=cover_box(im.width, im.height, W, H, z, fx, fy))
        raise ValueError(k)


def overlay(fr, card_name, a, cache={}):
    if a <= 0.01:
        return
    if card_name not in cache:
        c = Image.open(CARDS / f"{card_name}.png").convert("RGBA"); bb = c.getbbox()
        cache[card_name] = (c.crop(bb), bb[:2])
    c, pos = cache[card_name]
    m = c.getchannel("A").point(lambda v: int(v * a)) if a < 0.999 else c.getchannel("A")
    fr.paste(c.convert("RGB"), pos, m)


def caption_events(tl, vertical):
    ev = []
    pre = "vcap" if vertical else "cap"
    for L in tl["lines"]:
        parts = CAPS[L["id"]]; tot = sum(len(x) for x in parts); t = L["start"]
        for k, ptxt in enumerate(parts):
            d = L["dur"] * len(ptxt) / tot
            ev.append(dict(card=f"{pre}-{L['id']}-{k}", start=t, end=t + d + (0.25 if k == len(parts) - 1 else -0.04), text=ptxt))
            t += d
    if not vertical:
        srt = (MEDIA / "the-last-lighthouse.srt").read_text(encoding="utf-8").strip().split("\n\n")
        for f in tl["films"]:
            if not any(s.get("film_caps") and abs(s["start"] - f["start"]) < 0.01 for s in tl["shots"]):
                continue
            for blk in srt:
                n, tc, *txt = blk.strip().splitlines()
                a, b = [sum(float(x) * m for x, m in zip(p.replace(",", ".").split(":"), (3600, 60, 1))) for p in tc.split(" --> ")]
                if a >= f["src_t0"] and b <= f["src_t0"] + f["dur"]:
                    ev.append(dict(card=f"film-{n}", start=f["start"] + a - f["src_t0"], end=f["start"] + b - f["src_t0"], text=" ".join(txt).replace("<i>", "").replace("</i>", "")))
    return sorted(ev, key=lambda e: e["start"])


# ------------------------------------------------------------------------------------------ audio
def read_audio(path, t0=0.0, dur=None):
    c = av.open(str(path)); rs = av.AudioResampler(format="flt", layout="stereo", rate=SR); chunks = []
    if t0 > 0:
        c.seek(int(max(0, t0 - 1) * 1_000_000))
    first = None
    for f in c.decode(audio=0):
        if first is None:
            first = float(f.pts * f.time_base) if f.pts is not None else 0.0
        for r in rs.resample(f):
            chunks.append(r.to_ndarray().reshape(-1, 2))
    for r in rs.resample(None):
        chunks.append(r.to_ndarray().reshape(-1, 2))
    a = np.concatenate(chunks).astype(np.float32)
    off = int(round((t0 - (first or 0.0)) * SR)) if t0 > 0 else 0
    a = a[max(0, off):]
    if dur:
        a = a[: int(dur * SR)]
    return a


def fft_conv(x, ir):
    n = 1 << int(math.ceil(math.log2(len(x) + len(ir))))
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[: len(x)]


def onepole_lp(x, fc):
    # zero-phase-ish one-pole lowpass via FFT (gentle)
    n = len(x); f = np.fft.rfftfreq(n, 1 / SR); H = 1 / np.sqrt(1 + (f / fc) ** 4)
    return np.fft.irfft(np.fft.rfft(x) * H, n)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def score(tl, seed=7):
    """Original procedural score (code-synthesized, no samples): pads + bass + plucked arpeggio + pulse."""
    rng = np.random.default_rng(seed)
    N = int((tl["duration"] + 1) * SR); t = np.arange(N) / SR
    pad = np.zeros(N); bass = np.zeros(N); arp = np.zeros(N); pulse = np.zeros(N)
    bpm = 76; beat = 60 / bpm; bar = 4 * beat
    # D minor: Dm - Bb - F - C | Dm - Bb - Gm - A
    prog = [(50, [62, 65, 69]), (46, [62, 65, 70]), (41, [60, 65, 69]), (48, [60, 64, 67]),
            (50, [62, 65, 69]), (46, [62, 65, 70]), (43, [62, 67, 70]), (45, [61, 64, 69])]
    nb = int(tl["duration"] / bar) + 2
    for b in range(nb):
        root, chord = prog[b % len(prog)]
        s0 = int(b * bar * SR); s1 = min(N, int((b + 1) * bar * SR + 1.5 * SR))
        if s0 >= N:
            break
        tt = np.arange(s1 - s0) / SR; L = bar + 1.5
        env = np.clip(tt / 1.2, 0, 1) * np.clip((L - tt) / 1.5, 0, 1)
        for n in chord + [chord[0] + 12]:
            for det in (-0.07, 0.0, 0.07):
                fr = midi(n + det)
                pad[s0:s1] += env * (np.sin(2 * np.pi * fr * tt) + 0.3 * np.sin(4 * np.pi * fr * tt + 1) + 0.12 * np.sin(6 * np.pi * fr * tt)) / 12
        benv = np.clip(tt / 0.05, 0, 1) * np.exp(-tt / 2.2) * np.clip((L - tt) / 1.5, 0, 1)
        bass[s0:s1] += benv * (np.sin(2 * np.pi * midi(root - 12) * tt) + 0.35 * np.sin(2 * np.pi * midi(root) * tt)) * 0.45
        # arpeggio: 8th notes
        pat = [0, 1, 2, 1, 3, 2, 1, 2]
        notes = chord + [chord[0] + 12]
        for k in range(8):
            a0 = int((b * bar + k * beat / 2) * SR); dur = int(1.6 * SR)
            if a0 >= N:
                break
            a1 = min(N, a0 + dur); tk = np.arange(a1 - a0) / SR
            fr = midi(notes[pat[k]] + 12)
            e = np.exp(-tk / 0.45) * np.clip(tk / 0.004, 0, 1)
            arp[a0:a1] += e * (np.sin(2 * np.pi * fr * tk) + 0.4 * np.sin(4 * np.pi * fr * tk) * np.exp(-tk / 0.15)) * (0.16 if k % 2 == 0 else 0.11)
        # soft pulse on beats 1 and 3
        for k in (0, 2):
            a0 = int((b * bar + k * beat) * SR); a1 = min(N, a0 + int(0.5 * SR))
            if a0 >= N:
                break
            tk = np.arange(a1 - a0) / SR; fr = 55 * np.exp(-tk * 9) + 42
            pulse[a0:a1] += np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-tk / 0.16) * 0.7
    pad = onepole_lp(pad, 2200)
    # per-act layer gains
    g_pad = np.zeros(N); g_arp = np.zeros(N); g_pulse = np.zeros(N); g_bass = np.zeros(N)
    for a in tl["acts"]:
        s0 = int(a["start"] * SR); s1 = min(N, int(a["end"] * SR)); m = a["music"]
        if m <= 0:
            continue
        g_pad[s0:s1] = 0.9; g_bass[s0:s1] = 0.8 if a["act"] >= 2 else 0.45
        g_arp[s0:s1] = 0 if a["act"] in (1, 2) else 0.85
        g_pulse[s0:s1] = 0.9 if a["act"] in (6, 7, 8, 9) else (0.5 if a["act"] in (4, 5) else 0)
    sm = lambda g: fft_conv(g, np.hanning(int(2.0 * SR)) / (np.hanning(int(2.0 * SR)).sum()))
    mono = pad * sm(g_pad) + bass * sm(g_bass) + arp * sm(g_arp) + pulse * sm(g_pulse)
    # reverb
    irn = int(2.4 * SR); ir = rng.standard_normal(irn) * np.exp(-np.arange(irn) / SR / 0.7); ir[0] = 0; ir /= np.sqrt((ir ** 2).sum()) * 3
    wetL = fft_conv(mono, ir); wetR = fft_conv(mono, np.roll(ir, 331))
    st = np.stack([mono * 0.8 + wetL * 0.6, mono * 0.8 + wetR * 0.6], 1)
    return st / (np.abs(st).max() + 1e-9) * 0.5 if np.abs(st).max() > 1e-6 else st


def sfx_whoosh(dur=1.4, rng=np.random.default_rng(3)):
    n = int(dur * SR); x = rng.standard_normal(n); t = np.arange(n) / SR
    X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR)
    y = np.fft.irfft(X * np.exp(-((np.log(f + 1) - np.log(1500)) ** 2) / 1.2), n)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2.5
    y = y * env; y /= np.abs(y).max() + 1e-9
    return np.stack([y * (0.6 + 0.4 * t / dur), y * (1 - 0.4 * t / dur)], 1) * 0.22


def sfx_impact(rng=np.random.default_rng(5)):
    n = int(2.8 * SR); t = np.arange(n) / SR
    fr = 62 * np.exp(-t * 3) + 34
    y = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t / 0.9)
    nz = rng.standard_normal(n) * np.exp(-t / 0.05) * 0.15
    y = y + onepole_lp(nz, 1800); y /= np.abs(y).max()
    return np.stack([y, y], 1) * 0.42


def narration_track(tl, N):
    out = np.zeros((N, 2), np.float32)
    for L in tl["lines"]:
        a = read_audio(AUD / f"{L['id']}.wav")
        s0 = int(L["start"] * SR); s1 = min(N, s0 + len(a))
        if s1 > s0:
            out[s0:s1] += a[: s1 - s0] * 1.0
    return out


def mix(tl, path):
    N = int(tl["duration"] * SR)
    voice = narration_track(tl, N)
    mus = score(tl)[:N]
    if len(mus) < N:
        mus = np.pad(mus, ((0, N - len(mus)), (0, 0)))
    # duck music under narration and silence it under the film's own soundtrack
    act = np.zeros(N)
    for L in tl["lines"]:
        act[int((L["start"] - 0.25) * SR): int((L["start"] + L["dur"] + 0.3) * SR)] = 1
    duck = 1 - 0.75 * np.clip(fft_conv(act, np.ones(int(0.3 * SR)) / int(0.3 * SR)), 0, 1)
    film = np.zeros((N, 2), np.float32); fgate = np.ones(N)
    for f in tl["films"]:
        s0 = int(f["start"] * SR)
        if s0 >= N - SR:
            continue
        a = read_audio(FILM, f["src_t0"], f["dur"]); n = min(len(a), N - s0)
        fe = np.ones(n); r = int(0.35 * SR); fe[:r] = np.linspace(0, 1, r); fe[-r:] = np.linspace(1, 0, r)
        film[s0:s0 + n] = a[:n] * fe[:, None] * 1.05
        fgate[max(0, s0 - int(0.6 * SR)): s0 + n] = 0.08
    fgate = fft_conv(fgate, np.ones(int(0.8 * SR)) / int(0.8 * SR)); fgate[: int(0.8 * SR)] = 1
    # music fade in/out
    fade = np.ones(N); fi = int(1.5 * SR); fade[:fi] = np.linspace(0, 1, fi); fo = int(4.0 * SR); fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
    mus = mus * (duck * fgate * fade)[:, None] * 0.30
    sfx = np.zeros((N, 2))
    for s in tl["shots"]:
        if s["start"] > tl["duration"] - 3:
            continue
        if s.get("sfx") == "whoosh":
            w = sfx_whoosh(); s0 = max(0, int((s["start"] - 0.7) * SR)); n = min(len(w), N - s0); sfx[s0:s0 + n] += w[:n]
        if s.get("sfx") == "impact":
            w = sfx_impact(); s0 = int((s["start"] + 0.05) * SR); n = min(len(w), N - s0); sfx[s0:s0 + n] += w[:n]
    y = voice + mus + film + sfx
    y = np.clip(y, -1, 1).astype(np.float32)
    import soundfile as sf
    sf.write(path, y, SR, subtype="FLOAT")
    return path


def loudnorm(src, dst, I=-16.0, TP=-1.5):
    r = subprocess.run([FF, "-hide_banner", "-i", str(src), "-af", f"loudnorm=I={I}:TP={TP}:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True)
    js = json.loads(r.stderr[r.stderr.rfind("{"):r.stderr.rfind("}") + 1])
    af = (f"loudnorm=I={I}:TP={TP}:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:measured_LRA={js['input_lra']}:"
          f"measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true,aresample=48000")
    subprocess.run([FF, "-hide_banner", "-y", "-i", str(src), "-af", af, "-c:a", "pcm_s16le", str(dst)], check=True, capture_output=True)
    return js


# ----------------------------------------------------------------------------------------- render
def render(name, spec, W, H, out_path, preview=None, draft=False, keep_audio=None):
    tl = resolve(spec)
    if preview:
        tl["duration"] = min(tl["duration"], preview)
    work = HERE / "segments"; work.mkdir(exist_ok=True)
    (work / f"{name}-timeline.json").write_text(json.dumps(tl, indent=1, default=str))
    t0 = time.time()
    raw = work / f"{name}-mix.wav"; mix(tl, raw)
    norm = work / f"{name}-mix-norm.wav"; ln = loudnorm(raw, norm)
    if keep_audio:
        import shutil; shutil.copy(norm, keep_audio)
    print(f"[{name}] audio mixed in {time.time() - t0:.1f}s, {tl['duration']:.2f}s, input {ln['input_i']} LUFS", flush=True)
    R = Renderer(W, H); caps = caption_events(tl, H > W)
    nf = int(round(tl["duration"] * FPS))
    vf = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
    cmd = [FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-i", str(norm), "-map", "0:v", "-map", "1:a", "-vf", vf, "-c:v", "libx264", "-preset", "veryfast" if draft else "slow",
           "-crf", "23" if draft else "17", "-profile:v", "high", "-g", "60", "-bf", "2",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart",
           "-metadata", "title=CINEINK — From imagination to motion.",
           "-metadata", "comment=Automated edit (Playwright captures of cineink.vercel.app + saved Vast.ai GPU outputs, FFmpeg). Narration: Kokoro-82M synthetic voice. Music: original, code-synthesized. Cached GPU assets are labelled; montage is edited, not real-time.",
           str(out_path)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    shots = tl["shots"]
    labels_seen = []
    for fi in range(nf):
        t = fi / FPS
        k = max(j for j, s in enumerate(shots) if s["start"] <= t + 1e-6)
        s = shots[k]; lt = t - s["start"]
        fr = R.frame(k, s, lt)
        if k > 0 and lt < XF and not s.get("cut"):
            prev = shots[k - 1]
            pf = R.frame(k - 1, prev, t - prev["start"])
            fr = Image.blend(pf, fr, ease(lt / XF))
        # labels: visible for the shot (and following shots of the same beat with no label? no — per shot)
        if s.get("label") and s["kind"] != "plate":
            a = min(ease((lt - 0.3) / 0.5), ease((s["len"] - lt - 0.1) / 0.4)) if s["len"] > 1.2 else 1
            if s.get("label_hold"):
                a = min(a, ease((s["label_hold"] - lt) / 0.5))
            overlay(fr, s["label"], max(0, a))
        # final 1.2 s fade to black on the last shot
        for e in caps:
            if e["start"] <= t <= e["end"]:
                a = min(ease((t - e["start"]) / 0.14), ease((e["end"] - t) / 0.14))
                overlay(fr, e["card"], a)
        if t > tl["duration"] - 1.2:
            fr = Image.blend(Image.new("RGB", (W, H), (0, 0, 0)), fr, max(0, (tl["duration"] - t) / 1.2))
        if t < 0.6:
            fr = Image.blend(Image.new("RGB", (W, H), (0, 0, 0)), fr, t / 0.6)
        proc.stdin.write(fr.tobytes())
        if fi % 300 == 0:
            print(f"[{name}] frame {fi}/{nf}  {time.time() - t0:.0f}s", flush=True)
        # free readers of finished shots
        for j in list(R.readers):
            if j < k - 1:
                R.readers.pop(j).c.close()
    proc.stdin.close(); proc.wait()
    # SRT
    srt = []
    for n, e in enumerate(caps, 1):
        f = lambda x: f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{int(x % 60):02d},{int(round((x % 1) * 1000)) % 1000:03d}"
        srt.append(f"{n}\n{f(e['start'])} --> {f(e['end'])}\n{e['text']}\n")
    (work / f"{name}.srt").write_text("\n".join(srt), encoding="utf-8")
    print(f"[{name}] done in {time.time() - t0:.0f}s -> {out_path}", flush=True)
    return tl


if __name__ == "__main__":
    which = sys.argv[1]
    preview = float(sys.argv[sys.argv.index("--preview") + 1]) if "--preview" in sys.argv else None
    draft = "--draft" in sys.argv
    if which == "main":
        render("main", main_spec(), 1920, 1080, OUT / ("preview-main.mp4" if preview or draft else "cineink-hackathon-demo-1080p.mp4"), preview, draft,
               keep_audio=None if (preview or draft) else OUT / "cineink-mix-master.wav")
    elif which == "teaser":
        render("teaser", teaser_spec(), 1920, 1080, OUT / "cineink-social-teaser-1080p.mp4", preview, draft)
    elif which == "vertical":
        render("vertical", vertical_spec(), 1080, 1920, OUT / "cineink-social-vertical.mp4", preview, draft)
    elif which == "evidence":
        render("evidence", evidence_spec(), 1920, 1080, OUT / "cineink-live-evidence.mp4", preview, draft)
    elif which == "plan":
        tl = resolve(main_spec())
        for s in tl["shots"]:
            print(f"{s['start']:7.2f} {s['len']:5.2f} a{s['act']} {s['kind']:6} {Path(str(s['src'])).name}")
        for L in tl["lines"]:
            print(f"   line {L['id']} {L['start']:.2f}-{L['start'] + L['dur']:.2f}")
        print("duration", tl["duration"])

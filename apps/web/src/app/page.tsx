import { Hero } from "@/components/landing/Hero";
import { StoryToFilm } from "@/components/landing/StoryToFilm";
import { CharacterDNASection } from "@/components/landing/CharacterDNASection";
import { Showcase } from "@/components/landing/Showcase";
import { MotionPresentation } from "@/components/landing/MotionPresentation";
import { BuiltOnVast, ClosingCta, Faq, LiveVsDemo, UseCases } from "@/components/landing/InfoSections";

export default function Home() {
  return (
    <>
      <Hero />
      <StoryToFilm />
      <CharacterDNASection />
      <Showcase />
      <MotionPresentation />
      <UseCases />
      <LiveVsDemo />
      <BuiltOnVast />
      <Faq />
      <ClosingCta />
    </>
  );
}

import type { Metadata } from "next";
import { GpuConnect } from "@/components/connect/GpuConnect";

export const metadata: Metadata = {
  title: "GPU Connect",
  description: "Optional: connect your own GPU (local, Vast.ai or your own server) to CineInk. Your compute. Your creative freedom.",
};

export default function ConnectPage() {
  return <GpuConnect />;
}

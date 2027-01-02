import { UnityProvider } from "@/context/unity-context";
import { UnityShell } from "@/components/unity/unity-shell";
import { UnityVoiceHome } from "@/components/unity/unity-voice-home";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
      <UnityProvider>
        <UnityShell basePath="/unity">
          <UnityVoiceHome />
        </UnityShell>
      </UnityProvider>
    </div>
  );
}

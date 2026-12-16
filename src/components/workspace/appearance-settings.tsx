"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { SegmentedControl } from "@/components/ui/controls";
import { useAppearance } from "@/components/glass/appearance";

const choices = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;
export function AppearanceSettings() {
  const { appearance, change } = useAppearance();
  return (
    <fieldset className="settings-panel">
      <legend>Appearance</legend>
      <p>Follow your device or choose a theme for this browser.</p>
      <SegmentedControl
        label="Appearance"
        value={appearance}
        choices={choices}
        onChange={change}
      />
    </fieldset>
  );
}

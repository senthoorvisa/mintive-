export interface DemoEvent {
  readonly id: string;
  readonly timestamp: string;
  readonly principal: string;
  readonly action: string;
  readonly source: "Simulated";
}
export type Appearance = "system" | "light" | "dark";

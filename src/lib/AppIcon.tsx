import Svg, { Circle, Path, Rect } from "react-native-svg";
import type { ColorValue } from "react-native";

export type AppIconName = "home" | "transactions" | "summary" | "add" | "savings" | "settings";

export function AppIcon({ name, size, color }: { name: AppIconName; size: number; color: ColorValue }) {
  const common = {
    fill: "none" as const,
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" color={color} fill="none">
      {name === "home" && <Path {...common} d="M3 11l9-8 9 8M5 10v10h14V10" />}
      {name === "transactions" && <Path {...common} d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />}
      {name === "summary" && <>
        <Path {...common} d="M12 3a9 9 0 1 0 9 9h-9z" />
        <Path {...common} d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
      </>}
      {name === "add" && <>
        <Circle {...common} cx={12} cy={12} r={9} />
        <Path {...common} d="M12 8v8M8 12h8" />
      </>}
      {name === "savings" && <>
        <Rect {...common} x={3} y={6} width={18} height={14} rx={3} />
        <Path {...common} d="M5 6l11-3v3M16 13h.01" />
      </>}
      {name === "settings" && <>
        <Circle {...common} cx={12} cy={12} r={3} />
        <Circle {...common} cx={12} cy={12} r={7} />
        <Path {...common} d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
      </>}
    </Svg>
  );
}

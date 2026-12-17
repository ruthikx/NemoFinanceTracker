import Svg, { Circle, Path, Rect } from "react-native-svg";

export type TabIconName =
  | "index"
  | "money"
  | "nemo"
  | "plan"
  | "settings"
  | "plus"
  | "mic"
  | "trash"
  | "bell"
  | "logout"
  | "back"
  | "send";
export type CategoryIconName =
  | "all"
  | "food"
  | "transport"
  | "shopping"
  | "housing"
  | "utilities"
  | "health"
  | "entertainment"
  | "education"
  | "income"
  | "other";

export function TabIcon({
  name,
  color,
  size = 20,
  focused = false,
}: {
  name: TabIconName;
  color: string;
  size?: number;
  focused?: boolean;
}) {
  const strokeWidth = focused ? 2.1 : 1.75;

  switch (name) {
    case "index":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M3.5 10.5L12 3.5l8.5 7v8.5a2 2 0 0 1-2 2h-4.2v-5.5a2.3 2.3 0 0 0-4.6 0V21H5.5a2 2 0 0 1-2-2v-8.5Z"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            fill={focused ? color : "none"}
            fillOpacity={focused ? 0.18 : 0}
          />
        </Svg>
      );
    case "money":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect
            x="3"
            y="6"
            width="18"
            height="13"
            rx="3"
            stroke={color}
            strokeWidth={strokeWidth}
            fill={focused ? color : "none"}
            fillOpacity={focused ? 0.16 : 0}
          />
          <Path d="M3 10.5h18" stroke={color} strokeWidth={strokeWidth} />
          <Circle cx="16.5" cy="14.5" r="1.3" fill={color} />
        </Svg>
      );
    case "plan":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M20.5 12A8.5 8.5 0 1 1 12 3.5V12h8.5Z"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            fill={focused ? color : "none"}
            fillOpacity={focused ? 0.16 : 0}
          />
          <Path
            d="M14.8 3.9a8.5 8.5 0 0 1 5.3 5.3h-5.3V3.9Z"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "settings":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle
            cx="12"
            cy="8.5"
            r="3.5"
            stroke={color}
            strokeWidth={strokeWidth}
            fill={focused ? color : "none"}
            fillOpacity={focused ? 0.18 : 0}
          />
          <Path
            d="M5 19.5c1.5-3.1 4-4.5 7-4.5s5.5 1.4 7 4.5"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        </Svg>
      );
    case "plus":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 5v14M5 12h14"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </Svg>
      );
    case "mic":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="9" y="3.5" width="6" height="10.5" rx="3" stroke={color} strokeWidth={1.8} />
          <Path
            d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </Svg>
      );
    case "trash":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7"
            stroke={color}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "bell":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M6 10a6 6 0 1 1 12 0c0 4.5 1.8 6 2.5 7H3.5C4.2 16 6 14.5 6 10Z"
            stroke={color}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <Path d="M10 20a2 2 0 0 0 4 0" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      );
    case "logout":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "back":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M15 18l-6-6 6-6"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "send":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 19V5m0 0-5.5 5.5M12 5l5.5 5.5"
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="8" stroke={color} strokeWidth={strokeWidth} />
        </Svg>
      );
  }
}

export function ArrowBadgeIcon({
  direction,
  color,
  size = 14,
}: {
  direction: "up" | "down";
  color: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {direction === "down" ? (
        <Path
          d="M12 5v14m0 0-5-5m5 5 5-5"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <Path
          d="M12 19V5m0 0-5 5m5-5 5 5"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}

export function CategoryIcon({
  category,
  color,
  size = 18,
}: {
  category: string;
  color: string;
  size?: number;
}) {
  const key = category.toLowerCase();

  if (key === "food") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M7 4v7a2.5 2.5 0 0 0 5 0V4M9.5 4v16M17 4v16m0-16c1.8 1.6 2.5 3.6 2.5 6H17"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (key === "transport") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="4" y="6" width="16" height="11" rx="3" stroke={color} strokeWidth={1.8} />
        <Path d="M4 11.5h16M7.5 17v2M16.5 17v2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        <Circle cx="8" cy="14.2" r="1" fill={color} />
        <Circle cx="16" cy="14.2" r="1" fill={color} />
      </Svg>
    );
  }
  if (key === "shopping") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6 8h12l-1 11.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5L6 8Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Path d="M9 8V6.5a3 3 0 0 1 6 0V8" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
    );
  }
  if (key === "housing") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-8.5Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Path d="M9.5 20.5V14h5v6.5" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      </Svg>
    );
  }
  if (key === "utilities") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (key === "health") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (key === "entertainment") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="3.5" y="6" width="17" height="12" rx="2.5" stroke={color} strokeWidth={1.8} />
        <Path d="m10.5 9.5 4.5 2.5-4.5 2.5v-5Z" fill={color} />
      </Svg>
    );
  }
  if (key === "income") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth={1.8} />
        <Path
          d="M12 15.5v-7m0 0-3 3m3-3 3 3"
          stroke={color}
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="6" width="16" height="12" rx="3" stroke={color} strokeWidth={1.8} />
      <Path d="M4 10h16" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

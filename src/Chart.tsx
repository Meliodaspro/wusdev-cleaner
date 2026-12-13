import { Area, AreaChart, ResponsiveContainer } from "recharts";
import type { Reading } from "./data";
export default function Chart({
  field,
  color,
  samples,
}: {
  field: string;
  color: string;
  samples: Reading[];
}) {
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={samples}
          margin={{ top: 4, left: 0, right: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id={field} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".45" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey={field}
            stroke={color}
            strokeWidth={2}
            fill={"url(#" + field + ")"}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function toClampedPawns(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? 10 : -10;
  }
  const pawns = (Number(cp) || 0) / 100;
  return Math.max(-10, Math.min(10, Number(pawns.toFixed(2))));
}

export default function EvalGraph({ moves = [], currentPly = 0, onSelectPly }) {
  const data = [
    { ply: 0, moveLabel: 'Start', eval: 0.2, san: 'Start' },
    ...moves.map((m, idx) => {
      const ply = m.ply ?? idx + 1;
      const moveNum = Math.ceil(ply / 2);
      const side = ply % 2 === 1 ? '' : '...';
      return {
        ply,
        moveLabel: `${moveNum}${side}`,
        san: m.san || '',
        eval: toClampedPawns(m.evalCp ?? m.cp ?? m.evaluation, m.mate),
        classification: m.classification || '',
      };
    }),
  ];

  const handleChartClick = (state) => {
    const clickedPly = state?.activePayload?.[0]?.payload?.ply;
    if (clickedPly !== undefined && onSelectPly) {
      onSelectPly(clickedPly);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Evaluation Graph
        </h3>
        <span className="text-[11px] text-[var(--text-muted)]">Click any point to jump to move</span>
      </div>

      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            onClick={handleChartClick}
            margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
          >
            <defs>
              <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#EEEED2" stopOpacity={0.65} />
                <stop offset="95%" stopColor="#769656" stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="ply"
              stroke="#78746c"
              tick={{ fontSize: 10, fill: '#78746c' }}
              tickFormatter={(ply) => (ply === 0 ? '0' : Math.ceil(ply / 2))}
            />
            <YAxis
              domain={[-10, 10]}
              stroke="#78746c"
              tick={{ fontSize: 10, fill: '#78746c' }}
            />
            <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
            <ReferenceLine x={currentPly} stroke="#F5A524" strokeWidth={2} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#161512',
                borderColor: 'rgba(255,255,255,0.15)',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#eceae4',
              }}
              formatter={(value) => [`${value > 0 ? `+${value}` : value}`, 'Eval']}
              labelFormatter={(ply) => {
                const pt = data.find((d) => d.ply === ply);
                return pt ? `Ply ${ply}: ${pt.san}` : `Ply ${ply}`;
              }}
            />
            <Area
              type="monotone"
              dataKey="eval"
              stroke="#F5A524"
              strokeWidth={2}
              fill="url(#evalFill)"
              isAnimationActive={false}
              activeDot={{
                r: 5,
                fill: '#F5A524',
                stroke: '#161512',
                strokeWidth: 2,
                cursor: 'pointer',
              }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

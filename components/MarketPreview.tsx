import { PriceChart } from "./PriceChart";
import type { ClosePoint } from "../lib/coverage-types";
export function MarketPreview({
  name,
  ticker,
  points,
  products,
  trials,
}: {
  name: string;
  ticker: string;
  points: ClosePoint[];
  products: number;
  trials: number;
}) {
  return (
    <div className="preview">
      <div className="pvbar">
        <span>
          <i className="dot" />
          Company research
        </span>
        <small>HISTORICAL DAILY CLOSES</small>
      </div>
      <div className="pvbody">
        <h3>
          {name} <small>{ticker}</small>
        </h3>
        <PriceChart ticker={ticker} points={points} />
        <div className="pvforecast">
          <span>FDA product references</span>
          <b>{products}</b>
        </div>
        <div className="pvforecast">
          <span>Registered studies in coverage</span>
          <b>{trials}</b>
        </div>
      </div>
    </div>
  );
}

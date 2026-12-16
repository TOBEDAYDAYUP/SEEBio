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
        <PriceChart ticker={ticker} points={points} compact />
        <div className="pvstats">
          <div>
            <span>FDA product references</span>
            <strong>{products.toLocaleString("en-US")}</strong>
          </div>
          <div>
            <span>Registered studies in coverage</span>
            <strong>{trials.toLocaleString("en-US")}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

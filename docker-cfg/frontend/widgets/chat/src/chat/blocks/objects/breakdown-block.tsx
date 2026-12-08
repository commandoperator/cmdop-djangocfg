import { amountText, breakdownDigits, type BreakdownPayload, type ObjectsCapability } from "../../core";
import { useChatCopy, useChatLanguage } from "../../../i18n";
import { useObjectLink } from "./object-row";

export interface BreakdownBlockProps {
  readonly data: BreakdownPayload;
  readonly objects?: ObjectsCapability;
}

/**
 * `breakdown`: a calculation as a short card. The title, then the lines (label left, amount right in tabular figures, an
 * optional note under the label), a rule, and the total in bold. Negative amounts (a discount) carry a real minus sign.
 * Amounts go through the host's `formatPrice` like object prices, so a site that shows the buyer's currency shows it here.
 * `more` opens the full calculator, in place when it is a path of the site.
 */
export function BreakdownBlock({ data, objects }: BreakdownBlockProps) {
  const copy = useChatCopy().blocks;
  const locale = useChatLanguage();
  const link = useObjectLink(data.more?.href);
  const digits = breakdownDigits(data);
  const money = (value: number) => amountText(value, data.currency, locale, objects?.formatPrice, digits);
  return (
    <div className="chat-objects chat-breakdown" data-block="breakdown">
      <div className="chat-breakdown-card">
        <p className="chat-breakdown-title">{data.title}</p>
        <dl className="chat-breakdown-lines">
          {data.lines.map((line, i) => (
            <div key={i} className="chat-breakdown-line" data-negative={line.amount < 0 || undefined}>
              <dt>
                {line.label}
                {line.note ? <span className="chat-breakdown-note">{line.note}</span> : null}
              </dt>
              <dd>{money(line.amount)}</dd>
            </div>
          ))}
          <div className="chat-breakdown-line chat-breakdown-total">
            <dt>{copy.breakdownTotal}</dt>
            <dd>{money(data.total)}</dd>
          </div>
        </dl>
        {data.note ? <p className="chat-breakdown-footnote">{data.note}</p> : null}
      </div>
      {link ? (
        <a className="chat-objects-more" {...link}>
          {data.more?.label ?? copy.breakdownOpen}
        </a>
      ) : null}
    </div>
  );
}

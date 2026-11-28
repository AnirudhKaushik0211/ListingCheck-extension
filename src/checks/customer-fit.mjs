// Customer fit feedback (0.3.0): Amazon's own fit summary ("Runs small 62%", "Fit to Size Sentiment", the "Customers say" fit sentence) against the listing's size advice.
// This is customer feedback, not a statement by the listing, so it can only ever be a note or consistent, never an apparent inconsistency.
import { directFinding, uncheckedFinding } from '../finding.mjs';
import { sizeAdviceReadings } from './size.mjs';

const CUSTOMER_FIT_RULE = { id: 'fit-feedback', title: 'Customer fit feedback', text: 'Reads what customers say about the fit from Amazon\'s own summary on the page: the fit histogram ("Runs small 62%"), the "Fit to Size Sentiment" row, or the fit sentence of "Customers say". Individual reviews are never read. "Runs small" or "Runs large" while the listing gives no sizing advice, or advice that differs, is a note. The same direction as the listing\'s own advice (for example "size up") is consistent. "True to size" is consistent, unless the listing advises sizing up or down: that contradiction is a Medium-risk note. Mixed feedback and a fit sentence with no size direction are not compared. This is customer feedback, not a listing statement.' };
const CF_WORD = { small: 'runs small', large: 'runs large', true: 'fits true to size' };
const CF_ADVICE = { small: 'runs-small', large: 'runs-large' };
const CF_SOURCE = { histogram: "Amazon's fit histogram", row: "Amazon's Fit to Size Sentiment", summary: "Amazon's \"Customers say\" summary" };
const CF_ADVICE_DIR = { 'runs-small': 'sizing up', 'runs-large': 'sizing down' };
const CF_UP = { small: 'sizing up', large: 'sizing down' };
const cfSay = (r) => `${r.source.label} ${r.source.label === 'Bullets' ? 'say' : 'says'} '${r.raw}'`;
export const CHECK_FIT_FEEDBACK = {
  id: 'fit-feedback', attr: 'fit-feedback', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const fb = facts.fitFeedback;
    if (!fb) return uncheckedFinding('fit-feedback', 'no-feedback', CUSTOMER_FIT_RULE);
    if (fb.direction === 'mixed') return uncheckedFinding('fit-feedback', 'mixed-feedback', CUSTOMER_FIT_RULE);
    if (!CF_WORD[fb.direction]) return uncheckedFinding('fit-feedback', 'unclear-feedback', CUSTOMER_FIT_RULE);
    const pct = fb.percent != null ? ` (${fb.percent}%)` : '';
    const said = `customers say it ${CF_WORD[fb.direction]}${pct}`;
    const evCust = { sourceLabel: 'Customer feedback', level: 'product', kind: 'customers', text: String(fb.text || said).slice(0, 80), value: fb.direction + (fb.percent != null ? ' ' + fb.percent + '%' : '') };
    const advice = sizeAdviceReadings(ctx);
    const off = advice.filter((r) => r.value !== 'true');
    const evListing = (r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.q.sentence || r.raw).slice(0, 80), value: r.value });
    const tail = ' This is customer feedback, not a listing statement.';
    // Display wording (src/message.mjs): "Customers say it runs small (62%) — but the listing gives no sizing advice."
    const Said = `Customers say it ${CF_WORD[fb.direction]}${pct}`;
    const butSays = (r) => ({ text: `${Said} \u2014 but the listing says '${String(r.raw).slice(0, 60)}' (${r.source.label})` });
    if (fb.direction === 'true') {
      // Owner ruling: true to size against a listing that advises sizing up or down is a genuine contradiction, a Medium-risk note (not High).
      const r = off.find((x) => CF_ADVICE_DIR[x.value]);
      if (!r) return directFinding('fit-feedback', 'consistent', `Consistent: ${said}, and the listing gives no different sizing advice.`, [evCust], CUSTOMER_FIT_RULE, { say: { ok: `customers say it fits true to size${pct}, and the listing gives no different sizing advice` } });
      const adv = `Listing advises ${CF_ADVICE_DIR[r.value]} (${r.source.label})`;
      return directFinding('fit-feedback', 'note', `Note: ${adv}, but ${said}.${tail}`, [evCust, evListing(r)], CUSTOMER_FIT_RULE, { risk: 'medium', cautions: r.source.weak ? ['variant-description'] : [], say: { text: `Listing advises ${CF_ADVICE_DIR[r.value]} (${r.source.label}) \u2014 but customers say it fits true to size${pct}` } });
    }
    const same = off.find((r) => r.value === CF_ADVICE[fb.direction]);
    if (same) return directFinding('fit-feedback', 'consistent', `Consistent: the listing advises ${CF_UP[fb.direction]} (${cfSay(same)}), matching customer feedback that it ${CF_WORD[fb.direction]}${pct}.`, [evCust, evListing(same)], CUSTOMER_FIT_RULE, { say: { ok: `listing advises ${CF_UP[fb.direction]} ('${String(same.raw).slice(0, 60)}', ${same.source.label}), matching customer feedback that it ${CF_WORD[fb.direction]}${pct}` } });
    if (off.length) {
      const r = off[0];
      return directFinding('fit-feedback', 'note', `Note: ${said}, but ${cfSay(r)}.${tail}`, [evCust, evListing(r)], CUSTOMER_FIT_RULE, { cautions: r.source.weak ? ['variant-description'] : [], say: butSays(r) });
    }
    const t = advice.find((r) => r.value === 'true');
    const against = t ? `, but ${cfSay(t)}` : '; the listing gives no sizing advice';
    return directFinding('fit-feedback', 'note', `Note: ${said}${against}.${tail}`, t ? [evCust, evListing(t)] : [evCust], CUSTOMER_FIT_RULE, { say: t ? butSays(t) : { text: `${Said} \u2014 but the listing gives no sizing advice` } });
  }
};

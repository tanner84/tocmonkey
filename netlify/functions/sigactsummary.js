// 24-Hour SIGACT Summary — OpenAI-backed scheduled function.
const { getStore } = require('@netlify/blobs');
const { checkedText, datedSources, evidencePacket, VERIFIER_CONTRACT, verifiedReport, hold } = require('./_report-quality');
const { generateText } = require('./_openai');

const COCOM_AOR = {
  EUCOM:'Europe and Eurasia — Ukraine conflict, NATO posture, Balkans, Baltic states, Russian military activity, European defense industry. NOT Middle East, Africa, or Asia.',
  CENTCOM:'Middle East and Central Asia — Iraq, Syria, Iran, Yemen, Afghanistan, Red Sea/Arabian Gulf, Israel-Gaza. NOT Europe, Sub-Saharan Africa, or Asia-Pacific.',
  INDOPACOM:'Indo-Pacific — South China Sea, Taiwan Strait, North Korea, Southeast Asia, Australia/Japan/South Korea alliances. NOT Europe, Middle East, or Africa.',
};

async function fetchRSSItems(cocom, siteUrl) {
  const res = await fetch(`${siteUrl}/.netlify/functions/rss?cocom=${cocom}`, { signal:AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`RSS ${cocom} failed: ${res.status}`);
  const items = await res.json();
  return Array.isArray(items) ? items : [];
}

async function postToFacebook(message) {
  const pageId = process.env.FACEBOOK_PAGE_ID;
  const pageToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN || process.env.FACEBOOK_ACCESS_TOKEN;
  if (!pageId || !pageToken) throw new Error('Facebook env vars not set');
  const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/feed`, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({message,access_token:pageToken}), signal:AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`Facebook API ${res.status}: ${await res.text()}`);
  return res.json();
}

async function verifyPost(rawSource, generatedPost) {
  const prompt = `You are a fact-checking editor for a public military OSINT dashboard.\nReview the following 24-hour SIGACT summary and enforce these AOR rules:\n- EUCOM: ${COCOM_AOR.EUCOM}\n- CENTCOM: ${COCOM_AOR.CENTCOM}\n- PACOM: ${COCOM_AOR.INDOPACOM}\n\nRemove any bullet outside its AOR, any bullet not traceable to SOURCE MATERIAL, and any unsupported casualty numbers, unit/ship/commander names, causal claims, speculation, intent, outcomes, or next steps. If a section has fewer than 3 verified bullets, omit the entire section. ${VERIFIER_CONTRACT}\n\nSOURCE MATERIAL:\n${rawSource}\n\nPOST TO VERIFY:\n${generatedPost}`;
  const result = await generateText({ prompt, model:process.env.OPENAI_VERIFY_MODEL || 'gpt-5.6-terra', maxOutputTokens:850, reasoningEffort:'low', retries:1 });
  return result.text.trim();
}

exports.handler = async function() {
  const siteUrl = (process.env.URL || 'https://tocmonkey.com').replace(/\/$/, '');
  const now = new Date();
  const dateStr = now.toISOString().slice(0,10);
  const dateKey = `sigactsummary-${dateStr}`;

  try {
    const store = getStore('sitrep-dedup');
    if (await store.get(dateKey)) return { statusCode:200, body:`Already posted for ${dateKey}` };
  } catch(e) { console.warn('Blobs dedup check failed:', e.message); }

  const [eucomRes,centcomRes,indopacomRes] = await Promise.allSettled([
    fetchRSSItems('EUCOM',siteUrl), fetchRSSItems('CENTCOM',siteUrl), fetchRSSItems('INDOPACOM',siteUrl)
  ]);
  const eligible = [[eucomRes,'EUCOM'],[centcomRes,'CENTCOM'],[indopacomRes,'INDOPACOM']]
    .map(([result, area]) => datedSources(result.status === 'fulfilled' ? result.value : [], area, now.getTime()))
    .filter(items => items.length >= 3);
  if (!eligible.length) return hold('insufficient_dated_sources');
  const sources = eligible.flat();
  const rawSource = evidencePacket(sources);
  const prompt = `You are a military OSINT analyst writing a 24-hour SIGACT summary for a public geopolitical awareness page.\n\nAOR RULES:\n- EUCOM: ${COCOM_AOR.EUCOM}\n- CENTCOM: ${COCOM_AOR.CENTCOM}\n- PACOM: ${COCOM_AOR.INDOPACOM}\n\nSOURCE MATERIAL:\n${rawSource}\n\nWrite exactly:\n🌐 24-HR SIGACT SUMMARY | ${dateStr} UTC\n\n🔵 EUCOM\n- [location] — [factual, terse sentence]\n\n🟡 CENTCOM\n- [location] — [factual, terse sentence]\n\n🔴 PACOM\n- [location] — [factual, terse sentence]\n\n⚠️ All reporting derived from open-source media. Unverified. For situational awareness only. | tocmonkey.com\n\n#OSINT #EUCOM #CENTCOM #PACOM #TOCMonkey\n\nRules: each section uses only its own source list; minimum 3 real bullets or omit that section; locations first; no speculation/editorial/adjectives; do not add unsupported context; consolidate duplicates; max 5 bullets per section. Output only the post.`;

  let draftText;
  try {
    const result = await generateText({ prompt, model:process.env.OPENAI_SOCIAL_MODEL || 'gpt-5.6-luna', maxOutputTokens:850, reasoningEffort:'low', retries:2 });
    draftText = result.text.trim();
  } catch (error) {
    return { statusCode:500, body:`OpenAI generation failed: ${error.message}` };
  }
  if (!draftText) return { statusCode:500, body:'No content from OpenAI' };

  const verification = await checkedText(() => verifyPost(rawSource,draftText));
  if (verification.response) return verification.response;
  const finalText = verifiedReport(verification.text,sources,{min:3,max:5,digest:true,
    header:`🌐 24-HR SIGACT SUMMARY | ${dateStr} UTC`,
    footer:'⚠️ Open-source reporting. Attributed claims are not independently confirmed. | tocmonkey.com\n\n#OSINT #EUCOM #CENTCOM #PACOM #TOCMonkey'});
  if (!finalText) return hold('invalid_or_insufficient_citations');

  try {
    const fb = await postToFacebook(finalText);
    const postId = fb.id || fb.post_id || 'unknown';
    try { await getStore('sitrep-dedup').set(dateKey,postId); } catch(e) { console.warn('Dedup write failed:', e.message); }
    return { statusCode:200, body:JSON.stringify({ok:true,fb_post_id:postId,brief:finalText,provider:'openai'}) };
  } catch(error) {
    return { statusCode:500, body:JSON.stringify({ok:false,error:error.message,brief:finalText,provider:'openai'}) };
  }
};

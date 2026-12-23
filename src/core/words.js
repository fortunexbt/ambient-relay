// Small, inspectable readings of one message. Every pattern the relay relies on is here.
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'._+-]*/gu;
const COMMON = new Set(`a about after again all already also am an and any anybody anyone are as at back be because been before
being but by can can't cannot could did didn't do does doesn't doing don't done else even ever for from get gets getting give go going
good got had has have having he hello help here hey hi him his how i i'd i'll i'm i've if in into is isn't it it's its just know
last like ll look make makes many may maybe me mean more most much my need new no not now of off ok okay on one only or other our out
over please pls problem question re really right run running said same say see she should so some somebody someone something sorry still
such sure take than thank thanks that that's the their them then there there's these they they're thing things think this those
time to too try trying u ubuntu under up us use used using ve very want wants was way we well were what what's when where which
while who why will with won't work working works would yeah yes yet you you're your`.split(/\s+/));

const ASKS = [
  /\S+\s+\S+.*\?/,
  /\b(?:how|where|why|what|which|when) (?:do|does|did|is|are|can|could|would|should|to|the|i)\b/i,
  /\b(?:any|some)(?:one|body)\b.*\b(?:know|have|had|help|use|using|tell|explain|familiar|experience|got|tried|seen)/i,
  /\b(?:need|want|looking for|could use) (?:some |any |a little )?(?:help|advice|assistance)\b/i,
  /\bhelp (?:me|please|with|needed)\b|\bplease help\b/i,
  /\bi(?:'m| am|m) (?:trying|having|looking|getting|stuck|unable)\b/i,
  /\b(?:trouble|problems?|issues?) (?:with|getting|when|installing|after|on)\b/i,
  /\b(?:is|are|isn't|aren't|does|doesn't|won't|will|can|can't|cannot|not|never|stopped|quits?) (?:not )?(?:work|working|start|starting|boot|booting|load|loading|find|get|connect|detect|recogni[sz]e)/i,
  /\b(?:says|gives|getting|get|got|throws) (?:me )?(?:an? |the |this )?(?:\S+ )?error/i,
  /\b(?:crash(?:es|ed|ing)?|freez(?:es|ing)|froze|hangs|fail(?:s|ed|ing))\b/i,
];
const QUESTION_OPENER = /^(?:(?:hi|hey|hello|ok|okay|so|um+|and|also|guys|all|everyone|please)[\s,.!:]+){0,3}(?:how|what|where|why|which|when|who|is|are|does|do|did|can|could|would|should|has|have|any(?:one|body)|some(?:one|body))\b/i;
const TO_ANYONE = /\b(?:any(?:one|body)|some(?:one|body)|guys|everyone|folks|who (?:here|knows))\b/i;
const TROUBLE = /\b(?:error|errors|problem|problems|issue|issues|trouble|broken|broke|crash\w*|fail\w*|freez\w*|froze|stuck|won't|wont|doesn't|doesnt|can't|cant|cannot|unable|not working|no longer|wrong|missing)\b/i;
const HELP = /\b(?:help|need|please|plz|pls|trying to|want to|looking for)\b/i;
const REPLY_OPENER = /^(?:yes|yeah|yep|yup|no|nope|ok|okay|k|ah+|oh+|hm+|well|sure|thanks?|thx|ty|lol|haha\w*|right|true|then|but|because|cuz|it's|its|that|that's|you|try|just|use|also|maybe|sorry|got it|nvm|never ?mind|i see|cool|great|nice|and|or)\b/i;
const GREETING = /^(?:hi+|hey+|hello+|hiya|yo|morning|good (?:morning|evening|afternoon|night)|bye\w*|cya|brb|back|night|re|lol|gn|later)\b[^?]{0,24}$/i;
const THANKS = /\b(?:thanks?|thank you|thx|ty|cheers|solved|fixed it|that worked|works now|it works)\b/i;
const YOU = /\b(?:you|your|you're|u|ur)\b/i;

export function words(text) {
  return text.toLowerCase().match(WORD) ?? [];
}

export function contentWords(text) {
  return new Set(words(text).filter((word) => word.length > 2 && !COMMON.has(word)));
}

export function asksForSomething(text) {
  return !GREETING.test(text) && ASKS.some((pattern) => pattern.test(text));
}

export function readText(text) {
  return {
    questionMark: text.includes('?'),
    opensAsQuestion: QUESTION_OPENER.test(text),
    asks: asksForSomething(text),
    toAnyone: TO_ANYONE.test(text),
    trouble: TROUBLE.test(text),
    help: HELP.test(text),
    replyOpener: REPLY_OPENER.test(text),
    greeting: GREETING.test(text),
    thanks: THANKS.test(text),
    saysYou: YOU.test(text),
    command: /^[!/.]\w/.test(text),
    length: words(text).length,
  };
}

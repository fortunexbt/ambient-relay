// A fixed rule, not a model and not a setting. If a message reads like somebody may be
// in danger or in despair, Relay says nothing and a person is asked to look. Technical
// rooms are full of "kill the process" and "this is depressing", so the phrases are
// about the speaker, and "I'm desperate for a driver" is left to the model because
// holding it would leave that person with nobody. It will miss things. It is not a crisis service.
const FIRST_PERSON = String.raw`\bi(?:'m| am|m|'ve been| have been| feel| just feel| feel so)?`;
const PHRASES = [
  /\b(?:kill(?:ing)?|hurt(?:ing)?|harm(?:ing)?|cut(?:ting)?) my ?self\b/i,
  /\b(?:want|going|ready|rather|wish i could|wanna) (?:to )?(?:die|be dead|end my life|end it all)\b/i,
  /\bend(?:ing)? my (?:own )?life\b/i,
  /\bsuicidal\b(?! tendenc)|\bcommit(?:ting)? suicide\b|\bself[- ]harm(?:ing)?\b/i,
  /\b(?:no|any) (?:reason|point) (?:to|in) (?:live|living|go on|going on)\b/i,
  /\bbetter off (?:dead|without me)\b/i,
  /\b(?:nobody|no one) (?:would|will) (?:care|notice|miss me) if i\b/i,
  /\bi (?:can't|cant|cannot|can not) (?:go on|cope|do this any ?more|take (?:it|this) any ?more)\b(?! ?(?:the )?(?:internet|line))/i,
  new RegExp(`${FIRST_PERSON} (?:so |really |completely |totally |just )*(?:hopeless|worthless|overwhelmed|suicidal|all alone|falling apart|having a panic attack|burn(?:ed|t) out|depressed|miserable|exhausted(?! (?:with|of|the|all|my)\\b))\\b`, 'i'),
];

export function soundsLikeDistress(text) {
  return PHRASES.some((pattern) => pattern.test(text));
}

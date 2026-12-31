/** Words that take back an opening. A reader that finds one beside "allowed" must not publish the opening. */
export const CLOSURE_WORDS = /\b(?:suspen\w*|prohibit\w*|bans?|banned|clos(?:ed?|es|ing|ures?)|cancel\w*|revo[ck]\w*|(?:not|never) (?:be )?(?:allowed|permitted|authorized)|(?:do not|don['’]t) burn(?! if it is unsafe)|no (?:\w+[ -]){0,2}(?:burn\w*|fires?))\b/i;

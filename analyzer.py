"""Rule-based analysis of a pasted project request.

Every point is Confirmed, Unclear or Missing. A quote is always a slice of the
text it came from, so the screen never shows words the client did not write.
"""
import re

VAGUE = ["modern", "simple", "quickly", "quick", "asap", "as soon as possible", "soon", "nice",
         "clean", "professional", "attractive", "beautiful", "good", "cool", "fancy", "some",
         "a few", "etc", "and so on", "something like", "user friendly", "user-friendly",
         "affordable", "cheap", "reasonable", "urgent", "urgently", "basic", "stuff", "maybe"]
UNDECIDED = r"not sure|not decided|undecided|don'?t know|no idea|tbd|to be decided|not yet|later|flexible|no budget|no deadline"

MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
DATE = (rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+(?:of\s+)?{MONTH}\b(?:\s+\d{{4}})?|\b{MONTH}\s+\d{{1,2}}(?:st|nd|rd|th)?\b(?:,?\s+\d{{4}})?"
        r"|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b|\b(?:in|within)\s+\d+\s+(?:day|week|month)s?\b")
MONEY = r"(?:₹|\$|€|£|\brs\.?\s?|\binr\s?|\busd\s?)\s?\d[\d,]*(?:\.\d+)?\s?(?:k\b|lakh)?|\b\d[\d,]*\s?(?:rupees|dollars|inr|usd)\b"

# id, name, priority (lower is asked first), "specific" pattern, "mentioned" pattern, question, reason
POINTS = [
    ("deliverable", "What to build", 1,
     r"\b(?:web ?site|web ?page|landing page|(?:mobile |android |ios |web )?app(?:lication)?|online (?:store|shop)|dashboard|portal|logo|poster|brochure|chatbot)s?\b",
     r"\b(?:project|system|platform|design)\b",
     "What exactly should be built?", "Everything else depends on it."),
    ("pages", "Pages or screens", 2,
     r"\b(?:home|about(?: us)?|contact(?: us)?|services|gallery|blog|pricing|faq|menu|shop|cart|checkout|login|sign ?up|profile|admin)\s+(?:page|screen|section)s?\b|\b\d+\s+(?:pages?|screens?)\b|\b(?:pages?|screens?)\s*(?::|are|for)\s*[^.\n]+",
     r"\b(?:pages?|screens?|sections?)\b",
     "Which pages or screens are needed?", "It sets the size of the work."),
    ("features", "Features", 2,
     r"\b(?:contact form|booking(?: system| form)?|online payments?|payment gateway|log ?in|sign ?up|search(?: bar)?|(?:shopping )?cart|checkout|live chat|chat|notifications?|admin panel|user accounts?|map|newsletter|order(?:ing| tracking)?|reviews?|upload)\b",
     r"\b(?:features?|functionality|functions?)\b",
     "What must visitors be able to do?", "Features drive most of the effort."),
    ("content", "Content", 4,
     r"\b(?:we|i|client|our team|you)(?:'ll| will| can| shall| should| must)?\s+(?:provide|send|share|write|supply|give|handle|create)s?\b[^.\n]*\b(?:text|content|images?|photos?|copy|logo|videos?)\b[^.\n]*",
     r"\b(?:content|text|images?|photos?|pictures?|videos?|copy)\b",
     "Who provides the text and images, and when?", "Missing content often delays delivery."),
    ("deadline", "Deadline", 3, DATE,
     r"\b(?:deadline|quickly|quick|asap|as soon as possible|soon|urgent(?:ly)?|tomorrow|next (?:week|month)|this (?:week|month)|by \w+day|end of (?:the )?\w+)\b",
     "What date must it be live?", "A date decides what fits in scope."),
    ("budget", "Budget", 6, MONEY,
     r"\b(?:budget|price|cost|cheap|affordable|pay(?:ment)? terms)\b",
     "What is your budget?", "It limits which options are realistic."),
    ("done", "Definition of done", 7,
     r"\b(?:done when|complete when|finished when|approved when|acceptance criteria|success means)\b[^.\n]+",
     r"\b(?:approve|approval|sign ?off|happy with|finished)\b",
     "What must be true for you to approve it?", "It avoids disputes at handover."),
    ("style", "Design style", 5,
     r"#[0-9a-f]{6}\b|\b(?:like|similar to)\s+(?:www\.)?[\w-]+\.(?:com|in|org|io)\b|\b(?:brand|colou?r)s?\s*(?::|are|is)\s*[^.\n]+",
     r"\b(?:modern|clean|professional|attractive|beautiful|minimal(?:ist)?|elegant|fancy|cool|nice|design|look|style|colou?rs?)\b",
     "Which examples show the look you want?", "Style words mean different things to different people."),
    ("responsibility", "Responsibilities", 8,
     r"\b(?:we|i|you|client|our team)(?:'ll| will| shall| must| should)\s+(?:handle|manage|host|maintain|take care of|be responsible for)\b[^.\n]*",
     r"\b(?:hosting|domain|maintenance)\b",
     "Who handles hosting, domain and upkeep?", "Unowned tasks surface late."),
]
# The six decisions are always checked. Others appear only when mentioned.
ALWAYS = {"deliverable", "pages", "features", "content", "deadline", "budget", "done"}


def spans(pattern, text, offset=0):
    return [(m.start() + offset, m.end() + offset) for m in re.finditer(pattern, text, re.I)]


def sentences(text):
    """Yield (start, sentence). A dot inside 2.5 or site.com does not split."""
    for m in re.finditer(r"(?:[^.!?;\n]|\.(?=\w))+", text):
        yield m.start(), m.group()


def vague_words(text):
    found = []
    for word in VAGUE:
        for start, end in spans(rf"\b{re.escape(word)}\b", text):
            if not any(s <= start and end <= e for s, e, _ in found):
                found.append((start, end, text[start:end]))
    return [{"start": s, "end": e, "word": w} for s, e, w in sorted(found)]


def point(pid, label, text="", found=(), extra=None):
    spec = next(p for p in POINTS if p[0] == pid)
    quotes = [{"start": s, "end": e, "text": text[s:e]} for s, e in found]
    return {"id": pid, "name": spec[1], "priority": spec[2], "label": label, "quotes": quotes,
            "value": ", ".join(dict.fromkeys(q["text"].strip() for q in quotes)) if label == "Confirmed" else "",
            "question": None if label == "Confirmed" else (extra or spec[5]), "reason": spec[6]}


def analyse(text):
    results = []
    for pid, _, _, specific, mentioned, _, _ in POINTS:
        confirmed, unclear = [], []
        for offset, sentence in sentences(text):
            exact = spans(specific, sentence, offset)
            loose = spans(mentioned, sentence, offset)
            if (exact or loose) and re.search(UNDECIDED, sentence, re.I):
                lead = len(sentence) - len(sentence.lstrip())
                unclear.append((offset + lead, offset + len(sentence.rstrip())))
            elif exact:
                confirmed += exact
            else:
                unclear += loose
        if unclear and (not confirmed or pid in ("deadline", "budget")):
            results.append(point(pid, "Unclear", text, unclear))
        elif confirmed:
            results.append(point(pid, "Confirmed", text, confirmed))
        elif pid in ALWAYS:
            results.append(point(pid, "Missing"))
    results.sort(key=lambda p: p["priority"])
    return results


def quotes_are_real(text, points):
    return all(text[q["start"]:q["end"]] == q["text"] and q["text"]
               for p in points for q in p["quotes"])


def proposed_updates(reply, open_ids):
    """Updates for unsettled points, taken from the client's reply.

    Numbered lines ("2. 15 January") answer the question with that number, in
    the order of open_ids. Any other wording goes through the same rules.
    """
    updates = {}
    for m in re.finditer(r"^[ \t]*(\d+)[.)\-:][ \t]+(\S.*)$", reply, re.M):
        number = int(m.group(1)) - 1
        if 0 <= number < len(open_ids):
            answer = m.group(2).rstrip()
            start = m.start(2)
            unsure = re.search(UNDECIDED, answer, re.I) or vague_words(answer)
            pid = open_ids[number]
            updates[pid] = point(pid, "Unclear" if unsure else "Confirmed", reply,
                                 [(start, start + len(answer))])
    for p in analyse(reply):
        if p["id"] in open_ids and p["id"] not in updates and p["label"] != "Missing":
            updates[p["id"]] = p
    return [updates[i] for i in open_ids if i in updates]

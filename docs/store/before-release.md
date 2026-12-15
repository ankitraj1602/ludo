# Before the release

## 1. AdMob

Apps, then **Add app**: platform **Android**; listed on a store: **No**; app name **Ludo Baithak**. Then, under the app, **Ad units**, **Add ad unit**, twice:

| | First | Second |
| --- | --- | --- |
| Format | **Interstitial** (not rewarded interstitial) | **Banner** |
| Ad unit name | **Between games** | **Result** |
| Ad type | all ticked | all ticked |
| Automatic refresh | (has none) | Google optimised |
| Frequency capping | off: the app spaces them itself | (has none) |
| eCPM floor | off | off |
| Partner bidding | off | off |

Needed in the code, none of it secret: the **app ID** (`ca-app-pub-…~…`) and the two **ad unit IDs** (`ca-app-pub-…/…`).

Then:

- **Blocking controls**: block gambling and betting, social casino, dating, sexual content, get-rich-quick, and anything offering games for money. In India advertising such games is against the law.
- **Privacy & messaging**: make the European regulations message for the app. The app shows it where the law wants it.
- **Payments**: address and tax details. Google posts a PIN to the address at about $10 earned, and pays from $100.
- Never tap your own live ads. The app shows Google's test ads until the live IDs are in.
- After the release: link the app to its store page in AdMob, and put `app-ads.txt` on the site (`site/README.md`).

## 2. The name, as a trademark

The official search needs an email address or phone number and a code sent to it: https://tmrsearch.ipindia.gov.in/tmrpublicsearch/

1. Choose **Wordmark**.
2. Search each of these, in class **9** (apps), then **41** (entertainment), then **28** (games):
   - Match with: `LUDO BAITHAK`
   - Contains: `BAITHAK`, `BATHAK`, `BETHAK`, `BAITAK`, `बैठक`
   - Start with: `LUDO B`, `KHEL BAITHAK`
   - Phonetic: `BAITHAK`
3. Note every hit: number, class, status, owner, and what it is for.

| Status | What it means here |
| --- | --- |
| Registered | The strongest obstacle, if it is for games or apps |
| Accepted, Advertised | Nearly registered: treat it as if it were |
| Objected, Opposed | Still alive: look again later |
| Abandoned, Refused, Withdrawn, Removed | Rarely in the way |

What a search of the open web found (December 2026): nobody using exactly "Ludo Baithak". The nearest is **Khel Baithak: Callbreak & Ludo**, a small app on Google Play. "Baithak" by itself is used by many in entertainment. The register itself has not been searched.

Filing is form TM-A, ₹4,500 for each class for one person filing online, so ₹9,000 for 9 and 41. File the words first and the logo later. The world register: https://branddb.wipo.int/

## 3. The law: what is done, and what needs a person

Research, not legal advice.

Done in the app: rules accepted before the first online game and again every three months; block and report for anyone; names and voices switched off after three reports; no interest-based ads for anybody; no advertising number; deletion inside the app; a privacy policy and rules that say what the code does; no stakes of any kind.

| To decide or to ask a lawyer | Why |
| --- | --- |
| Whose name is published as **Grievance Officer** | Indian rules for services that carry users' messages want a named person. It goes into `OFFICER` in `server/wrangler.jsonc` |
| What to do about players **under 18** from **13 May 2027** | India's data protection law counts everybody under 18 as a child and wants a parent's provable consent. Choices: online play for adults only, a birth-date question that keeps younger players offline, or parental consent |
| Whether the app may **delete at once** | One of the new rules asks for some records to be kept for a year; another asks for 180 days. The app deletes immediately, and reports after seven days |
| Whether a free game needs **registration** under the Online Gaming Act | The published notes say a free game without stakes does not |
| **India only**, or the world | Elsewhere brings a representative in the EU and duties in the UK. India first is simpler |

Complaints have to be acknowledged within 24 hours and settled within 7 days; a sexual recording of a person, within 2 hours. Somebody has to read support@sandboxmoney.com every day.

Not done: the privacy policy and the rules in Hindi.

## 4. Twelve testers

A personal Play account made after 13 November 2023 needs a **closed test with at least 12 testers, opted in for 14 days in a row**, before it may ask for release. Collect about 20 Google account addresses, because some drop out and the days have to be unbroken.

## 5. The app on a phone

1. Settings, About phone: tap **Build number** seven times.
2. Settings, System, **Developer options**: switch on **USB debugging**. On Xiaomi, Redmi and Poco also **Install via USB**.
3. Connect the cable, choose **File transfer**, and tap **Allow** when the phone asks about this computer.

Try on the phone: page changes, holding to talk and hearing it on a second phone, vibration, a test ad after the third game, an incoming call in the middle of a game, flight mode in the middle of an online game.

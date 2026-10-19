# Call transcription and transcript classification: options and costs

Research for Stefan, 2026-10-18. Every source in the list at the end was read on 2026-10-18;
citations are `[n]`. "VR" marks a vendor-reported accuracy claim.

> **Scoped down (Stefan, 2026-10-18):** transcription uses what Lovable's AI gateway offers
> (GPT Transcribe, Gemini 3.5 Transcribe). The other vendors below are background only.

## Lovable's options and the split test (added 2026-10-18)

Speaker labels are required unless they cost significantly more (Stefan). The split test runs
the three options below on about 20 significant calls, including at least one long call. It
scores phone numbers, names, street names and speaker labels, and records credits per arm.

| Arm | Provider price per minute | 5,000 / 15,000 min a month | Speaker labels |
|---|---|---|---|
| GPT Transcribe (Lovable default) | $0.0045 [2] | $22.50 / $67.50 | No. OpenAI's diarizing variant isn't in Lovable's list |
| Gemini 3.5 Transcribe | $0.005 ($0.003 audio in + $0.002 text out) [5] | $25 / $75 | Google: up to 8 speakers, 30 min max when diarizing [24]. Lovable's docs don't say whether the gateway passes it through |
| Gemini 3.8 Flash, asked for Caller/Business labels | ~$0.002, estimated: 1,500 audio tokens/min at $0.75/1M + ~250 output tokens/min at $3.75/1M [5]; thinking tokens, if any, add to it | ~$10 / ~$30 | By prompt only; may paraphrase |

- Lovable bills these as credits. Provider prices are the floor, and the markup is unknown: Pro
  top-ups are $15 per 50 credits [29], with no published per-model rate. The test's credit use
  per arm gives the real price.
- Gemini 4 Argon also accepts audio. Its output is $10/1M tokens until 2026-11-30, then $20 [5];
  its audio input price wasn't listed. It's a fourth arm only if Flash's labels are poor.
- **Checked 2026-10-18 on one Oak Point recording from 2025:** the S3 link is public (no sign-in),
  and the file is WAV, 8 kHz, 16-bit, **mono**. So channels can't be split, and speaker labels
  must come from the model. That's ~0.96 MB a minute: a call over ~14.5 min exceeds Gemini's
  14 MB limit, and one over ~26 min exceeds GPT's 25 MB, unless it's converted to MP3 first.
  Current recordings may differ; check one when the webhook delivers it.

## Summary

1. **Price is not what separates the options.** Every serious cloud speech-to-text option costs
   $8–$90 a month at 15,000 minutes. Only Google Chirp at list price costs more (~$240). Choose on
   accuracy with phone audio and names, and on how well it fits a Deno edge function.
2. **The most accurate cloud models on the independent AA-WER board** [12] are MAI-Transcribe-2
   (2.0%), ElevenLabs Scribe v2 (2.2%), Grok Voice Transcribe 2.0 (2.3%), Gemini 3.5 Transcribe
   (2.6%), AssemblyAI Universal-3.5 Pro (3.0%) and OpenAI GPT Transcribe (3.3%). No independent
   benchmark found tests these models on narrowband (8 kHz) calls, so Stefan's own calls have to
   decide it.
3. **Pick for transcription: ElevenLabs Scribe v2.** It is near the top on accuracy, takes the
   recording's URL, replies by webhook, includes diarization and handles Spanish (~$55/month at
   15k min). **Runner-up: Grok Voice Transcribe 2.0.** It costs a third as much and xAI claims it
   leads on telephony (VR). It answers synchronously and publishes no retention policy.
4. **"Jev" is almost certainly TypeSafe AI's Jev** (high confidence). It is a "decision model"
   launched 2026-09-15 that costs $0.042 per 1M input tokens, with output free. Lovable's AI
   gateway already lists it as "Jev Latest" [1][30].
5. **Classifying calls costs well under $2 per 1,000 calls with any cheap model.** Pick Jev, for
   its calibrated probabilities, or GPT-6 Luna, which can give a written reason. Run both against
   50–100 calls Stefan has labelled by hand.

## Context that shapes the choice

- **Size and channels.** Twilio serves recordings as 128 kbps WAV (~0.96 MB/min, so a 15-minute
  call is ~14.4 MB) or 32 kbps MP3 (~0.24 MB/min) by adding `.mp3`. Call recordings are stored
  dual-channel by default [27]. If CallSling passes dual-channel files through, the caller and
  the business are already on separate channels, and a multichannel mode can replace diarization.
  This is unverified for CallSling (see the last section).
- **Edge function limits.** Supabase edge functions get 256 MB of memory, a wall clock of 150 s
  (free) or 400 s (paid), and 2 s of CPU time [28]. A vendor that fetches a URL and posts back to
  a webhook needs no long-running function. A synchronous upload API has to finish inside the
  wall-clock limit.
- **The previous app already did this.** The earlier reports app transcribed through Lovable's AI
  gateway (`call-sync-dash`, `transcribe-audio`; see `01-callsling-sol.md` in this folder).

## 1. Cloud speech-to-text options

Prices are for pre-recorded (batch) audio. "AA-WER" is Artificial Analysis's word error rate:
lower is better. It is independent, but its data is mostly clean audio. 50% is AA-AgentTalk,
scripted voice-agent and call-centre prompts read aloud, not narrowband calls [12][13].

| Option | $/audio min | Accuracy evidence | Diarization | Spanish | URL in / async | Max file | Data use |
|---|---|---|---|---|---|---|---|
| **MAI-Transcribe-2** (Microsoft, Azure Speech) | $0.00167 ($0.10/hr, introductory until 2026-12-31; permanent price unpublished) [14] | AA-WER 2.0% [12]; best WER, 6.2%, on Speko's board, methodology unclear [16]; FLEURS 5.2% (VR) [14] | Yes, but a user reports failures on recordings over ~15 min; Microsoft has not published a limit [17] | Yes, plus Spanglish code-switching [15] | Multipart upload only, synchronous [18] | <2 h, <250 MB [18] | Not checked |
| **ElevenLabs Scribe v2** | $0.00367 ($0.22/hr); keyterms +$0.05/hr [7] | AA-WER 2.2% [12] | Yes, up to 32 speakers; agent/customer role labels [19][20] | Yes, 90+ languages [20] | `source_url` + webhook [19] | 3 GB, 10 h [20] | Zero retention is enterprise-only [19] |
| **Grok Voice Transcribe 2.0** (xAI) | $0.00167 ($0.10/hr; diarization included) [21] | AA-WER 2.3% [12]; "on telephony it leads every model we tested" (VR) [21]; phone entities 5.0% WER for v1 (VR) [22] | Yes, plus multichannel [22][23] | Yes, auto-detect [21] | `url` field; synchronous reply, no webhook [23] | 500 MB [23] | Not published on the pages read |
| **Gemini 3.5 Transcribe** (Google) | ~$0.005 ($2/1M audio-in + $12/1M text-out tokens) [5] | AA-WER 2.6% [12] | Yes, up to 8 speakers [24] | Yes, 85+ languages [24] | Synchronous; no Batch API [24] | 1 h; 30 min with diarization [24] | Paid tier: not used to improve products [5] |
| **AssemblyAI Universal-3.5 Pro** | $0.00383 ($0.21/hr + $0.02/hr diarization) [4] | AA-WER 3.0% [12]; 4.7% WER on noisy 8 kHz calls for the older Universal-3 Pro (third party, Retell) [26] | Yes (add-on) [4] | Yes, 18 languages; Spanish 9.41% WER (VR) [32] | `audio_url` + `webhook_url` [31] | 5 GB, 10 h [31] | **Trains on data by default**; paid plans can opt out for free [33] |
| **OpenAI GPT Transcribe** | $0.0045 [2] | AA-WER 3.3% [12] | No; only `gpt-4o-transcribe-diarize` ($0.006) diarizes [2][3] | Yes (language hints) [3] | Upload only, synchronous [3] | 25 MB [3] | Not trained on; transcription keeps no abuse logs [34] |
| OpenAI gpt-4o-transcribe / mini / whisper-1 | $0.006 / $0.003 / $0.006 [2] | AA-WER 4.0% / 4.5% / — [12]; ~8.9% on telephony (third party) [26] | No [3] | Yes | Upload only [3] | 25 MB [3] | As above [34] |
| **Deepgram Nova-3** | $0.0043 (multilingual $0.0052) [6] | AA-WER 5.2% [12]; 5.26% on real calls (third party) [26] | Included [6] | Multilingual model [6] | `url` + `callback`, with retries [35][36] | Not found | Opt-out per request (`mip_opt_out`); docs warn of a "pricing impact" [37] |
| **Qwen3-ASR-Flash-Filetrans** (Alibaba Model Studio) | $0.0021 ($0.000035/s; 10 h free for 90 days) [9] | Not on AA's board; open Qwen3-ASR-1.7B: 16.07% on dialog-accented English (VR) [38] | Not confirmed | Yes (the open model lists `es`) [38] | URL required, asynchronous [10] | 2 GB, 12 h [10] | Not checked |
| Groq Whisper large-v3 / v3-turbo | $0.00185 / $0.00067 [11] | AA-WER 4.6% (turbo) [12] | No (not documented) [11] | Yes | `url` param [11] | 25 MB free, 100 MB dev tier [11] | Not checked |
| Speechmatics Melia / Enhanced | $0.004 / $0.0125 [8] | AA-WER 4.9% (Melia) [12]; 4.0% (Enhanced) [12] | Included [8] | Yes | `fetch_data` + notification webhook [39] | Not found | 33% off if you allow training [8] |
| Rev AI Reverb | $0.00333 ($0.20/hr) [40] | AA-WER 5.9% [12] | Not checked | Foreign languages $0.30/hr [40] | Not confirmed | Not found | Not checked |
| Google Chirp (Speech-to-Text V2) | $0.016; "dynamic batch" $0.003 [41] | AA-WER 4.3% (Chirp 3) [12] | Not checked | Yes | Not checked | Not checked | Cheaper if Google may log your data [41] |
| **Lovable AI gateway** | Credits; rate "based on the underlying provider model costs", no per-model table [1][29] | Same as the underlying model: "GPT Transcribe" (default) or "Gemini 3.5 Transcribe" [1] | Not documented | Gemini: 85+ languages [1] | Through the generated backend function and `LOVABLE_API_KEY` [30] | 25 MB (GPT), **14 MB (Gemini)** [30] | Enterprise: zero-retention models only, unless an admin opts in [1] |

Notes:
- **On phone audio the evidence is thin.** AA's board is the best independent source, but it
  isn't narrowband. The Retell figures [26] come from a voice-agent company and combine its own
  tests with other people's numbers. xAI's telephony lead is its own claim. Treat every row as a
  prior to test against, not a verdict.
- **Gemini through the Lovable gateway is capped at 14 MB.** A 15-minute WAV is ~14.4 MB [27],
  so long calls must be sent as MP3.
- **Lovable gateway billing.** Each workspace gets a 4-credit monthly AI grant [1][29]. Pro
  top-ups cost $15 for 50 credits [29]. The docs say how many credits a dollar of provider cost
  uses nowhere, so the gateway's real price per minute is unknown.
- **"Strong 2026 newcomers"** on AA's board also include Alibaba's Fun-Realtime-ASR-preview
  (1.7%, streaming preview), StepFun StepAudio 3 (2.5%), Mistral Voxtral Small (2.8%) and Zoom
  Scribe V2 Pro (2.8%) [12]. They are not assessed here.

## 2. Monthly cost, top candidates

Per-minute price × minutes. Diarization is included in each row.

| Candidate | $/min | 5,000 min | 15,000 min |
|---|---|---|---|
| MAI-Transcribe-2 (introductory price) | 0.00167 | $8.33 | $25.00 |
| Grok Voice Transcribe 2.0 | 0.00167 | $8.33 | $25.00 |
| ElevenLabs Scribe v2 (+ keyterms) | 0.00367 (0.00450) | $18.33 ($22.50) | $55.00 ($67.50) |
| AssemblyAI Universal-3.5 Pro + diarization | 0.00383 | $19.17 | $57.50 |
| Gemini 3.5 Transcribe (approx.) | ~0.005 | ~$25.00 | ~$75.00 |
| OpenAI gpt-4o-transcribe-diarize (GPT Transcribe without diarization: $0.0045) | 0.006 | $30.00 | $90.00 |
| *Ref: Qwen3-ASR-Flash-Filetrans* | 0.0021 | $10.50 | $31.50 |

## 3. "Jev" and cheap classifiers

**Identification: TypeSafe AI's Jev, high confidence.** Lovable's AI docs list "Jev Latest" as
its only "Typed Decision Model": "classification, routing, scoring, and yes/no probabilities" [1].
TypeSafe announced it on 2026-09-15 as a "System One model" that returns typed choices, scores
and yes/no answers with calibrated probabilities, never prose [42]. That matches every clue:
2026, trending, cheap, built for classification. Other possible mishearings (e.g. "Gemma",
"GPT") match less well. They aren't a decision model and weren't launched in 2026.

**What Jev is and its limits.** It costs $0.042 per 1M input tokens, and output is free [42][43].
TypeSafe describes it as early access [42]. Per Lovable's docs it is "trained primarily on
English", so test other languages first [30]. TypeSafe's known weaknesses: counting, arithmetic
and dates, accuracy that drops as unrelated content grows, and literal reading of instructions
[44]. TypeSafe says it doesn't train on user data. Zero retention is enterprise-only [45]. It
gives a score with no reasons, which Simon Willison calls a step back towards black-box ML [46].

**Cost per 1,000 calls.** Assumes 1,500 input tokens per call, so 1.5M tokens per 1,000 calls.
Output is assumed to be ~50 tokens per call (a label plus a short reason), except GPT-5 nano,
budgeted at ~200 tokens because it reasons.

| Model | $/1M in | $/1M out | Per 1,000 calls | Notes |
|---|---|---|---|---|
| **Jev** (TypeSafe) | 0.042 | free | **~$0.06** | Choice question with a probability per option. In Lovable's gateway [1]. No written reason |
| OpenAI GPT-5 nano | 0.05 | 0.40 | ~$0.16 | Reasoning model; 2024 knowledge cutoff [47] |
| **OpenAI GPT-6 Luna** | 0.10 | 0.50 | **~$0.18** | Structured outputs [48]. In Lovable's gateway as "GPT-6 Luna" [1] |
| Anthropic Claude Haiku 5.5 | 0.10 | 0.50 | ~$0.18 | Under 100k-token prompts [49]. Not in Lovable's list, which has Haiku 4.5 ($1/$5, ~$1.75) [1][49] |
| Google Gemini 3.1 Flash Lite | 0.25 | 1.50 | ~$0.45 | Also takes audio ($0.50/1M) [5] |

At 2,000 calls a month every option costs under $4. Choose on accuracy, calibration and whether a
written reason is needed for auditing.

## 4. Recommendation

**Transcription**
- **Top pick: ElevenLabs Scribe v2.** It is near the top of AA-WER [12]. The edge function sends
  `source_url` and gets a webhook back, so it never waits on a long call [19]. Diarization and
  agent/customer labels are included [19]. It supports Spanish and up to 1,000 keyterms (Client
  names, local street names) [19]. Trade-offs: about twice Grok's price, and zero retention is
  enterprise-only.
- **Runner-up: Grok Voice Transcribe 2.0.** It is tied cheapest among the leaders and xAI claims
  the best telephony results (VR) [21]. Diarization, multichannel and URL input come at no extra
  cost [23]. Trade-offs: the reply is synchronous, so a 15-minute call must finish inside the
  150/400 s wall clock (likely, but measure it). No data-retention terms were found.
- **Also worth one test run:** AssemblyAI Universal-3.5 Pro. It handles URLs and webhooks well and
  has the only third-party 8 kHz result [26]. Turn off its default training on data first [33].
  MAI-Transcribe-2 has the best score but a reported diarization failure on ~15-minute calls and
  an introductory price that ends this year [14][17]. The Lovable gateway's GPT Transcribe needs no
  new vendor, but has no diarization and an unknown credit rate.

**Classification**
- **Top pick: Jev via the Lovable gateway.** It is the cheapest, and its probability per label
  lets low-confidence calls go to a human. Trade-offs: launched a month ago, early access,
  English-first, gives no reason.
- **Runner-up: GPT-6 Luna** with a JSON schema that returns a label, a confidence and a one-line
  reason. It is also in the gateway, and the reason makes it easier to audit.

**Test before committing**
1. Choose 20 calls: short and long, voicemails, noisy or speakerphone, at least 2 in Spanish, and
   ones where the caller says a phone number, a name and a street address. Write the correct
   values for those fields by hand.
2. Run the top two, plus AssemblyAI if there's time, on the same files, both MP3 and WAV, and
   dual-channel if CallSling provides it. Score **entity accuracy** (digits, names, streets)
   alongside WER.
3. Check whether each vendor can fetch the CallSling recording URL directly, or whether it needs
   authentication, and time the synchronous options inside an edge function.
4. Label 50–100 past transcripts as lead, spam, vendor pitch or existing customer. Run Jev and
   GPT-6 Luna on them and compare accuracy, and whether Jev's probabilities separate right answers
   from wrong ones.

## Not verified / open

- How many credits the Lovable AI gateway charges per transcribed minute or per Jev call, and
  whether its GPT Transcribe can diarize. The docs give no rates [1][29][30].
- Whether CallSling recordings are public URLs, WAV or MP3, mono or dual-channel. The Twilio
  defaults [27] may not carry through.
- Accuracy on narrowband phone audio for every vendor. No independent 8 kHz benchmark covering
  current models was found. The Retell figures [26] are third-party and mixed in method.
- MAI-Transcribe-2's permanent price, its diarization length limit, and data handling.
- Retention or training terms for xAI, Alibaba Model Studio, Groq, Microsoft MAI and ElevenLabs
  (non-enterprise).
- Whether Deepgram charges more when `mip_opt_out` is set, and its maximum file size.
- Rev AI's URL/webhook parameters and diarization; the API reference page didn't render.
- Diarization and 8 kHz handling in Qwen3-ASR-Flash-Filetrans. Its feature details come from a
  third-party page [10]; Alibaba's own docs page timed out.
- Whether Google Chirp 3 qualifies for the $0.003 dynamic-batch rate.
- Which Qwen model Stefan runs locally. Qwen3-ASR-1.7B/0.6B are open (Apache-2.0) [38], and the
  cloud Qwen3-ASR-Flash is the hosted equivalent [9].
- Jev's context window. 32k tokens comes from InfoQ (secondary), not TypeSafe.

## Sources (all read 2026-10-18)

1. Lovable, AI gateway docs: https://docs.lovable.dev/integrations/ai
2. OpenAI pricing: https://developers.openai.com/api/docs/pricing
3. OpenAI speech-to-text guide: https://developers.openai.com/api/docs/guides/speech-to-text (and model page https://developers.openai.com/api/docs/models/gpt-transcribe)
4. AssemblyAI pricing: https://www.assemblyai.com/pricing
5. Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing
6. Deepgram pricing: https://deepgram.com/pricing
7. ElevenLabs API pricing: https://elevenlabs.io/pricing/api
8. Speechmatics pricing: https://www.speechmatics.com/pricing
9. Alibaba Model Studio pricing: https://www.alibabacloud.com/help/en/model-studio/model-pricing
10. Qwen3-ASR-Flash-Filetrans (third-party summary of Alibaba docs): https://www.eachlabs.ai/alibaba/qwen3-asr/alibaba-qwen3-asr-flash-filetrans-speech-to-text
11. Groq speech-to-text docs: https://console.groq.com/docs/speech-to-text
12. Artificial Analysis STT leaderboard: https://artificialanalysis.ai/speech-to-text
13. AA-WER v2 methodology: https://artificialanalysis.ai/articles/aa-wer-v2
14. Microsoft AI, MAI-Transcribe-2 launch (2026-09-03): https://microsoft.ai/news/mai-transcribe-2-is-the-fastest-most-accurate-and-cheapest-speech-recognition-model-in-the-world/
15. Microsoft Learn, MAI-Transcribe: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe
16. Speko benchmarks: https://benchmarks.speko.ai/
17. Microsoft Q&A, MAI-Transcribe-2 diarization failure over ~15 min (2026-09-05): https://learn.microsoft.com/en-ie/answers/questions/5995065/mai-transcribe-2-speaker-diarization-fails-on-reco
18. Azure Transcriptions - Transcribe REST reference: https://learn.microsoft.com/en-us/rest/api/speechtotext/transcriptions/transcribe?view=rest-speechtotext-2025-10-15
19. ElevenLabs STT API reference: https://elevenlabs.io/docs/api-reference/speech-to-text/convert
20. ElevenLabs STT overview: https://elevenlabs.io/docs/overview/capabilities/speech-to-text
21. xAI, Grok Voice Transcribe 2.0 (2026-09-18): https://x.ai/news/grok-voice-transcribe-2
22. xAI, Grok STT/TTS APIs (2026-04-17): https://x.ai/news/grok-stt-and-tts-apis
23. xAI STT REST reference: https://docs.x.ai/developers/rest-api-reference/inference/speech-to-text
24. Gemini 3.5 Transcribe model page: https://ai.google.dev/gemini-api/docs/models/gemini-3.5-transcribe
25. (number not used)
26. Retell AI, best STT models (2026-09-08; third party): https://www.retellai.com/blog/best-speech-to-text-models
27. Twilio Recording API: https://www.twilio.com/docs/voice/api/recording
28. Supabase Edge Function limits: https://supabase.com/docs/guides/functions/limits
29. Lovable credits and usage: https://docs.lovable.dev/introduction/credits-and-usage
30. Lovable AI features: https://docs.lovable.dev/features/ai
31. AssemblyAI limits FAQ and webhooks: https://www.assemblyai.com/docs/faq/are-there-any-limits-on-file-size-or-file-duration-for-files-submitted-to-the-api , https://www.assemblyai.com/docs/pre-recorded-audio/webhooks
32. AssemblyAI multilingual / Universal-3.5 Pro languages: https://www.assemblyai.com/blog/multilingual-speech-to-text-api , https://www.assemblyai.com/docs/getting-started/models
33. AssemblyAI data retention and model training: https://www.assemblyai.com/docs/data-retention-and-model-training
34. OpenAI, your data: https://developers.openai.com/api/docs/guides/your-data
35. Deepgram pre-recorded reference: https://developers.deepgram.com/reference/speech-to-text/listen-pre-recorded
36. Deepgram callback: https://developers.deepgram.com/docs/callback
37. Deepgram Model Improvement Partnership Program: https://developers.deepgram.com/docs/the-deepgram-model-improvement-partnership-program
38. Qwen3-ASR-1.7B model card: https://huggingface.co/Qwen/Qwen3-ASR-1.7B
39. Speechmatics batch input: https://docs.speechmatics.com/speech-to-text/batch/input
40. Rev AI pricing: https://www.rev.ai/pricing
41. Google Cloud Speech-to-Text pricing: https://cloud.google.com/speech-to-text/pricing
42. TypeSafe, Introducing System One models and Jev (2026-09-15): https://typesafe.ai/blog/introducing-system-one-models-and-jev
43. TypeSafe homepage ("$42 per billion input tokens"): https://typesafe.ai/
44. TypeSafe, Jev 1.13 jaggedness: https://docs.typesafe.ai/model-jaggedness/jev-1.13.md
45. TypeSafe legal: https://docs.typesafe.ai/legal.md
46. Simon Willison on Jev (2026-09-21): https://simonwillison.net/2026/Sep/21/jev/
47. OpenAI GPT-5 nano: https://developers.openai.com/api/docs/models/gpt-5-nano
48. OpenAI GPT-6 Luna: https://developers.openai.com/api/docs/models/gpt-6-luna
49. Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing

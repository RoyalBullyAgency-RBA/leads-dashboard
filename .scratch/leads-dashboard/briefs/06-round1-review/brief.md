# Brief: review round 1 of the grilling on ticket 06 and the user's answers

Working directory `C:/Users/Anon/Code/Work`. Stefan, the user, asked for your opinion on the
questions Claude put to them and on their own answers. Claude has not yet replied to the
answers; its reading of them is deliberately left out.

## Context to read

- `leads-dashboard/.scratch/leads-dashboard/map.md` (settled decisions, open areas).
- `leads-dashboard/.scratch/leads-dashboard/issues/06-what-a-message-looks-like.md`, the ticket
  being grilled, including its 2026-10-17 comment.
- The `## Answer` sections of issues `01` to `05` in the same folder.
- `leads-dashboard/GLOSSARY.md` (Channel, Message, Lead) and `royal-bully-ops/GLOSSARY.md`.
- Who decides what, in `C:/Users/Anon/.claude/CLAUDE.md` under "Who decides what": the user
  owns scope and behaviour; Claude owns implementation and presentation. Questions to the user
  should describe a choice by its consequence for a rep, with technical alternatives kept out.
- Related ops records: `royal-bully-ops/.scratch/lovable-email/issues/18-sender-mjk-and-dns-undo.md`
  (2026-10-10: notification email only to Michael and the business; visitor emails scrapped)
  and `royal-bully-ops/.scratch/lovable-email/issues/23-retry-duplicates-and-unrecorded-results.md`
  (form field standard, still awaiting Stefan's yes).
- `royal-bully-ops/.scratch/site-contacts-and-forms/issues/01-show-our-facades-and-standard-forms.md`.

## The questions as Claude asked them (verbatim, second version)

Q1 - A Message to a Facade phone or address no Client claims (a CallSling number missing from
every config, or an unconfigured domain): (a) kept in an "unassigned" pile for a rep to assign
to a Client; (b) kept but hidden until someone adds it to a config; (c) refused.
Recommended (a): under Michael's one-number-one-site rule, an unclaimed number can only mean we
forgot to set it up, so a rep should see it.

Q2 - A Message with no way to reach the person (a hidden-number call, a chat without a name or
phone, a form with only a message): (a) kept and shown to reps, marked "no contact details"; a
phone number turned up by a transcript counts as contact details; (b) kept as a record only,
never shown to reps; (c) not kept. Recommended (a): forms can require a name and phone, but
calls and chats can't, so the app accepts whatever arrives.

Q3 - Forms the visitor didn't finish (Home Base's 3-step form records a phone typed at step 1):
(a) not a Message, only what the person chose to send counts; (b) a Message if it has a phone
or email. Recommended (a): they didn't hit send; sites can keep their own records of these.

Q4 - Sign-ups that aren't asking for work (San Antonio's newsletter, Nu Sunn's guide download):
(a) captured as Messages on their own Channel, marked as sign-ups, not counting as Leads unless
the person also asks for work; (b) left on the sites, out of the app. Recommended (a).

Q5 - Where a web visitor came from: should every form send the page, the referrer, the campaign
tags and the ad click ID, so later reports can tie a job to an ad? Recommended yes, in the same
Lovable message as the form standard.

Q6 - Where form spam gets stopped: (a) sites block only obvious bots (hidden trap field or a
challenge) and send everything else to the app, which marks spam; (b) sites also filter
suspected spam and never send it, so a real lead caught by mistake is lost. Recommended (a).

## Stefan's answers (verbatim, dictated by speech-to-text)

> I don't understand your question for Q1.
>
> I mean, for message, also don't understand Q2
>
> For Q3, um, isn't this highly variant on the forms? Because there are some conventions out
> there that, let's say, there's a multi-step form where I've only filled in the first step.
> Um, and then like after, I don't know, an X amount of time, it will... say the, like, it will
> remind the person to finish filling up the form or something. But I don't know if that applies
> to ours. Because I'd like to interact with the lead as well. But hold on. Isn't the scope like,
> because I feel like right now the way that it's currently configured where only Michael sends
> a message in recent where it's only a single API key for multiple projects instead of using
> their domain, where previously I've had an email effort, check the Royal Bully Ops where for
> each client website, I've inputted a recent API key where in the DNS, I've like managed it
> where the recent websites that we own use their own domain instead of Michael, where I also
> notify the lead instead of Just simply sending a message to the client. But now that Michael
> said that, just only send a message to the client for the lead and then what will happen is
> that a single API key will be supplied to all lovable projects.
>
> So in regards to that, like what do you mean by message?
>
> For Q4, I mean, I'd rather classify them as spam Oh, wait. Newsletter, huh? I don't know the
> existing implementation regarding that. Like, let's say San Antonio's newsletter, right? I do
> not know what arrangements do they have for there. And in the client contact artifact, I'll
> link it later. Um, that's the current clients that we are aware of. I don't know about the
> others. Like why the email effort excluded them, but here's a list.
>
> For Q5, we're a web visitor came from. I mean, I'd like attribution. Let's say, for example,
> website. Like, I mean, as long as we have the form, um, and I think this is where you're right
> about the form where this effort should come first rather than the form. Where uh, now that
> you mentioned a certain like ID, like internally, there's some hidden fields that were
> submitted, like our database can read. And don't over-index on this. This is just how I think.
> Like, one of the ways to skin the cat so that we know that it came from the website instead
> of, let's say, an ads or something.
>
> For six seems like a an easy choice.

("recent" is speech-to-text for Resend.)

## What to answer

1. Per question: what, if anything, Stefan's answer settles; where it shows the question was
   unclear or used a term he reads differently, and why; and how you would re-ask it, in plain
   words, by its consequence for a rep. Keep implementation choices out of what goes to him.
2. Any scope question his answers raise that the map doesn't cover yet, and which ticket it
   belongs to (06 or another), with the evidence from the files.
3. Anything in round 1 that should have been Claude's own implementation call rather than a
   question, or a question missing from 06's frontier.
4. Where the recorded facts contradict the questions as asked.

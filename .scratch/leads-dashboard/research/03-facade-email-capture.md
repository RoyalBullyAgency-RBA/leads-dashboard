Status: **needs a decision**. cPanel supports Facade capture, but an ordinary forwarder with both a Business destination and a capture pipe does **not establish “store in the app first, then forward.”** The forwarding owner and outage behaviour need Stefan’s decision.

1. **Capture mechanism and runtime — documented facts**

   | Requirement | cPanel feature | Important boundary |
   |---|---|---|
   | Capture one Facade address | **Email → Forwarders → Advanced Options → Pipe to a Program** | Runs a local executable; receives email and headers through STDIN. |
   | Capture a domain’s catch-all | **Email → Default Address → Advanced Options → Pipe to a Program** | Handles invalid/unrouted recipients; existing valid addresses do not fall through to it. |
   | Capture through matching rules | **Global Email Filters → Pipe to a Program** | Filters cover the cPanel account and support multiple actions; the rule’s scope matters. |

   Sources: [Forwarders](https://docs.cpanel.net/cpanel/email/forwarders/), [Default Address](https://docs.cpanel.net/cpanel/email/default-address/), [Email filters](https://docs.cpanel.net/knowledge-base/email/how-to-configure-email-filters/).

   The executable needs a suitable shebang and permissions such as `0700`. This is a noninteractive server process, not Client-site code. On EasyApache 4, `/usr/local/bin/php` invokes PHP CLI; `/usr/bin/php` invokes CGI. Installed interpreters, extensions and HTTPS egress on this host remain unverified. A working interpreter/HTTP client with permitted egress could POST the message to the app. [cPanel Forwarders](https://docs.cpanel.net/cpanel/email/forwarders/), [PHP CLI package](https://docs.cpanel.net/ea4/php/easyapache4-and-the-ea-php-cli-package/).

   **Observed on this server:** WHM displayed cPanel **138.0.15**, AlmaLinux **8.10**. Its Advanced Editor assigns virtual-alias pipes to the domain owner and their home directory, selecting ordinary, jailed or CageFS transports according to account configuration. All displayed pipe variants use `return_output`. Evidence: existing WHM tab `810238466`, Basic/Advanced Editor, **2026-10-15 approximately 00:40–00:43 SGT**.

2. **Failure handling — facts, with deployed defaults still an inference**

   | Pipe outcome | Documented consequence |
   |---|---|
   | Silent exit `0` | Exim considers pipe delivery successful. |
   | Silent temporary-error exit | Delivery defers and follows the retry schedule. Defaults include `EX_TEMPFAIL` and `EX_CANTCREAT`, conventionally `75` and `73`. |
   | Ordinary nonzero exit | Permanent failure and bounce. |
   | Any stdout/stderr with `return_output` | Failure/bounce, even after exit `0`; this includes warnings, HTTP responses and blank lines. |
   | Timeout under defaults | Process killed; delivery fails. Default timeout is one hour, with `timeout_defer=false`. |

   These are [Exim pipe semantics](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-the_pipe_transport.html), not tests run here. The displayed transports omit overrides for those defaults. cPanel independently warns that [script output causes a bounce](https://docs.cpanel.net/cpanel/email/forwarders/).

   WHM displayed the general retry rule `F,2h,15m; G,16h,1h,1.5; F,4d,8h`: retries extend to a four-day cutoff. After retry expiry, another failure bounces; cutoff timing follows Exim’s failure history. Evidence: the same Advanced Editor observation; interpretation: [Exim retry configuration](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-retry_configuration.html).

   **Inferences:** exiting successfully before durable storage can lose the app’s copy, because Exim considers delivery finished. Conversely, app storage followed by a lost HTTP acknowledgement can cause duplicate intake when the pipe retries. Durable acknowledgement and idempotent intake therefore need verification.

3. **Attachments, size and existing filtering**

   - **Piping does not inherently remove attachments.** The body contains MIME parts. Retaining the complete received stream can preserve attachments; extracting only text cannot. However, Exim’s pipe defaults can add an mbox-style prefix and normalize line endings, so the stream is not necessarily identical to the SMTP wire message. [MIME](https://www.rfc-editor.org/rfc/rfc2046.html), [Exim pipe transport](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-the_pipe_transport.html).
   - cPanel documents a **default whole-message limit of `50M`**, with SMTP `552` rejection above the configured limit. I did **not establish this server’s effective value**: `message_size_limit` was absent from the rendered configuration. Resend’s sending API documents **40 MB per email after attachment Base64 encoding**. App intake/storage limits and Business-mailbox limits remain unchecked. [cPanel size limit](https://support.cpanel.net/hc/en-us/articles/360052645873-Restrict-emails-based-on-message-size), [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email).
   - An address pipe sees mail that survives earlier processing. SMTP rejection happens before acceptance; system filters run before address routing. Consequently, the pipe cannot capture every attempted email. [Exim reception and delivery](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-how_exim_receives_and_delivers_mail.html), [System filtering](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-systemwide_message_filtering.html).

   **Observed current settings:** SpamAssassin forced globally on; scan threshold **1,000 KB**; dangerous-attachment filtering on; global spam Subject rewriting on; external spam forwarding blocked with action **`fail`**. No inbound rejection or bounce threshold based on spam score was selected. Evidence: WHM Basic Editor observation above.

   The 1,000 KB setting is a **scanning threshold**, not an acceptance limit. The dangerous-attachment list includes `.eml`; `fail` on blocked forwarded spam sends a notification to the sender. Account-specific filters were not inspected. [WHM setting definitions](https://docs.cpanel.net/whm/service-configuration/exim-configuration-manager-basic-editor/).

4. **Who forwards afterwards**

   | Option | Ordering and authentication consequence | Reply consequence |
   |---|---|---|
   | Existing server forward plus separate pipe | Redirected destinations are independent; Business delivery can succeed while capture fails. SRS can repair forwarding SPF, but does not itself provide DMARC alignment with the original visible From. | Can preserve original From/Reply-To. |
   | Server forwards after app acknowledgement | Could enforce storage first, but requires coordination beyond the proposed ordinary two-destination forwarder. The forwarding authentication considerations remain. | Can preserve original reply destination. |
   | App sends a new email through Resend after storage | Allows app-controlled ordering and per-Client destinations. From must use a verified Royal Bully-controlled domain; authentication belongs to that new sender. It cannot simply impersonate arbitrary visitors’ From addresses. | Explicitly set the intended Reply-To. |

   Sources: [Exim redirected deliveries](https://www.exim.org/exim-html-current/doc/html/spec_html/ch-how_exim_receives_and_delivers_mail.html), [SRS/DMARC limitations](https://www.rfc-editor.org/rfc/rfc7960.html#section-2.2), [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction), [Resend sending reference](https://github.com/resend/resend-skills/blob/main/skills/resend/references/sending/overview.md).

   **Observed:** SRS is already enabled. **Conditional risk:** original DKIM can survive forwarding if signed content remains unchanged; rewriting a signed Subject can invalidate it. Thus the observed spam Subject rewriting can impair original DKIM when rewriting occurs. [RFC 7960](https://www.rfc-editor.org/rfc/rfc7960.html#section-3.2.3).

   Ticket 36 calls the two-destination setup **proposed**; later comments record plain stopgap forwards with capture deferred. The newer map says the app “keeps, decides and forwards.” These describe different ordering contracts. [Ticket 36](/C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/36-facade-emails-forward-and-capture.md:12), [stopgap](/C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/36-facade-emails-forward-and-capture.md:87), [map](/C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/map.md:29).

5. **Subdomains for Trake and Adventure Rhyme**

   The capture mechanism is the same. The Facade subdomain needs its **own MX pointing to a resolvable mail host on this server**, recognition by cPanel, and local mail routing. The parent domain must retain remote routing so Business mail goes to its existing provider. cPanel documents this arrangement and warns that automatic routing detection uses its **local zone**, not a live DNS lookup. [Subdomain arrangement](https://support.cpanel.net/hc/en-us/articles/360050167394-How-to-Host-a-Subdomains-Mail-Locally-While-the-Parent-Domain-s-Mail-is-Hosted-Remotely), [Email Routing](https://docs.cpanel.net/cpanel/email/email-routing/).

   **Current DNS check:** `Resolve-DnsName -Type MX -DnsOnly` returned **three MX records for Trake**—Proofpoint priorities 10/20 and Outlook protection priority 25—and **five Google MX records for Adventure Rhyme**. Evidence: command output in this run, approximately **00:43 SGT**. Ticket 36 still records both Facade subdomains as unprovisioned; their exact names remain undecided. [Ticket 36 rows](/C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/issues/36-facade-emails-forward-and-capture.md:49).

   **Unverified risk:** provider-side routing can also affect delivery; Microsoft supports matching accepted subdomains. Neither Microsoft nor Google tenant routing settings were inspected. [Microsoft subdomain routing](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/manage-accepted-domains/enable-mail-flow-for-subdomains).

6. **Decisions for Stefan and proposed next checks**

   - **Who sends after storage?** Server forwarding preserves the original message identity; Resend creates a message from a controlled sender. **Recommendation for Stefan’s approval:** app-controlled Resend sending after durable app storage, matching the stated ordering.
   - **What happens during an app outage?** Direct temporary failure eventually reaches Exim’s bounce cutoff. **Recommendation:** durable server-side acceptance with recorded retries, while Business forwarding waits for app storage. This is a proposed implementation contract, not an existing capability verified here.
   - **Where should Business replies go?** Original Reply-To/From reaches the sender directly; a Facade Reply-To brings replies through capture. That behaviour belongs to Stefan. The former preserves normal reply semantics. [Reply-To semantics](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.2).
   - **Does capture include catch-all traffic or mail blocked before the pipe?** That is a scope decision for Stefan: catch-all traffic includes unknown recipients, while earlier filtering makes some messages unavailable to address capture.

   **Hypothesis:** sending app output to a Facade, or to a Business address that forwards back to it, can create repeated capture or a loop. Proposed checks include destination validation, recorded outbound/inbound relationships and automatic-response handling; none were run. [Automatic-response guidance](https://www.rfc-editor.org/rfc/rfc3834.html#section-3.1.7).

   Next, verify the effective server limits, selected account runtime and app intake contract, then propose an isolated test covering attachments/Bcc, silent success and failure exits, warnings, lost acknowledgements, concurrency, loops, and final SPF/DKIM/DMARC results.

Coverage: examined the named repo documents and relevant tickets, official cPanel/WHM, Exim, Resend, Microsoft documentation and RFCs; inspected WHM Basic/Advanced Editors; queried both parent domains’ MX records. Broad repo output was truncated, so relevant sections were reread. Resend’s older attachment guide failed to load; the current sending API supplied the size evidence. No inbox contents, delivery headers, account filters, provider tenant settings or app endpoint were inspected.

**Nothing was changed, sent, downloaded or tested. No browser tabs were opened; the existing WHM tab was returned to its original page.**
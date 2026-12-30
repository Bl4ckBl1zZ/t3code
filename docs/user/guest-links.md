# Guest links

Share a live thread with multiple guests. Anyone with the link can join in a browser without an account. You choose whether to review their messages or let them send directly to the agent.

## Prerequisites and sharing

- Enable **Settings → Labs → Guest links** on the host machine (turning it off pauses all active guest links on that machine).
- Link the host to [T3 Connect](./remote-access.md) and keep it online while the guest uses the link.

1. Open the thread's menu (or command palette / mobile long-press) and choose **Share with guest**.
2. Leave **Allow direct messages to the agent** off to review each message. Turn it on only if you trust everyone with the link. Their messages and attachments can start work using your provider account and the thread’s current permissions, including Full access if enabled.
3. Choose **Create link** and send the same link to each guest. It has no time limit. To invite more people later, open **Share with guest → Show current link**.
4. With review on, choose **Send** or **Dismiss** for each request at the end of the thread. A message you send while the agent works follows your **Follow-up behavior** setting. With direct send on, messages run immediately, and guests choose **Steer** or **Queue** in their composer for when the agent is working. Each guest chooses a display name. Everyone sees the name on sent messages. Only the sender and owner see pending requests.

**Stop sharing** revokes access for everyone, including guests who saved the thread. Archiving the thread or unlinking T3 Connect also ends the link. To see every thread a machine shares, open **Settings → Sharing & access** and pick the machine (on mobile, one list covers every machine the filter shows). **Shared threads** lists each link that has not expired, used or not, with its own **Stop sharing** (on mobile, tap the thread). To change permissions or limit who can return, choose **Create new link** and send it only to the people you want to keep. This replaces the previous link.

Older one-time invitations still expire after 24 hours. Create a new link to switch to reusable access.

## Save a thread shared with you

Join in your browser and choose **Add to T3 Code**. Sign in if prompted and confirm the host in the app. The thread appears under **Shared with me** in the desktop and web sidebar. On iOS, open **T3 Account → T3 Connect**. You can reopen or remove it there.

Saving a thread stores its title, your guest identity and a shortcut in your account. The owner can still end access. Removing the shortcut leaves the original browser session open.

## What guests can see and attach

- **Visible**: Thread messages, files, agent replies, images, reasoning, plans, questions, and command output. Anything the agent printed is visible—only share threads you're comfortable exposing.
- **Restricted**: No diffs, file browser, model switching, forking, reverting, or answering approvals/questions.
- **Review limits**: Up to three requests per guest and 20 across the thread can wait for approval.
- **Long text**: Pasted text over the 4,000-character message limit is attached as a text file.
- **Attachments**: Up to 4 files (10 MB total) per message (PNG, JPEG, GIF, WebP images + other files), up to 20 MB total across pending unapproved messages. Dismissing or ending the link deletes pending files.

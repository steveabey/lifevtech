# Live Lessons

Live, whole-class lessons on laptops and iPads. The teacher picks a lesson and gets a 4-letter room code and a QR code. Pairs join, and every screen follows the teacher's slides.

Lessons included:
- **Life vs Tech: The Balance Quest**: *I can explain how using technology can be a distraction from other things, in both a positive and negative way.*
- **Digital Dilemmas & Online Respect**
- **Self-Image & Identity: Examining Online Profiles** (49 steps from the 75-minute plan)
- **Activity tour**: a short try-out lesson that uses every kind of activity.

## Choosing and deleting slides

- **Before a lesson:** on the Start a lesson screen, pick the lesson and press **🗂 Choose slides**. Tap any slide to hide it, and tap it again to bring it back. **Show all slides** resets the lesson. This computer remembers your choice.
- **During a lesson:** hover over a slide in the list on the left and click its **✕**. It is removed straight away and stays hidden next time on this computer. Bring it back with **Choose slides**.

To add more lessons, see **LESSONS.md**.

## What the teacher can do

- **Move the slides** with ◀ ▶ (or the arrow keys). Every laptop follows.
- **Freeze** (or press F) pauses every laptop. Pupils see "Screens paused" and can't type.
- **Time to listen** (or press L) flashes a full-screen message on every laptop, plays a short chime, and freezes them. Use ▾ for other messages or type your own. **Unfreeze** releases everyone.
- **Answers on laptops** lets pupils see the whole class wall, not just their own answers.
- **Click any pair** in the bar at the bottom to bring up their screen. **Show on all laptops** puts their work on every laptop.
- **Hide an answer**: hover over an answer and click 🙈.
- **⏱ Timer**: choose 30 seconds to 10 minutes, or type any length. The countdown shows on every screen and on yours, and turns orange then red near the end. At zero there's a chime, "Time's up!" flashes, and the screens freeze (you can untick the freeze). You can pause, add time, or stop it. Some slides suggest a time, and the Timer button lights up yellow when they do.
- **Traffic lights and hands up**: pupils can tap green, amber or red, or put a hand up, at any time. These show on the pair bar at the bottom with a count. Clear a hand from the pair's screen, or reset everything from the ⋯ menu.
- **Quiz**: answers stay hidden until you press *Show the answer*. Pupils then see if they were right, and pairs build a ⭐ score.
- **⋯ menu**: add a quick question (typed answers, vote, word cloud or 1–10 scale), hide pair names, turn the chime on or off, clear a slide, reset traffic lights, present mode, full screen, end lesson.
- **End lesson** signs everyone out and deletes all names and answers.

## Life vs Tech lesson (26 slides)

Teaching slides (🖼️) from the Balance Quest deck appear on every laptop as you teach them, in between the interactive parts.

1. Joining screen: The Balance Quest, the learning objective, a QR code and the room code
2. 💬 What do you use technology for that needs you to really concentrate?
3. 💬 Why do you need to pay attention to it? Can you do anything else at the same time?
4. 🖼️ Technology is like water for a growing plant
5. 📊 Do you ever lose track of time when using technology?
6. 🖼️ Why is it so hard to stop? (sticky tech)
7. 📊 Which "sticky" trick catches you out the most?
8. 💬 If a child spent all their time on an online game, what might they miss out on?
9. 📊 How do you decide what to do on a device?
10. 🖼️ The Challenge: Life vs Tech
11. 🃏 The Life and Tech cards
12–15. 🖼️ Rounds 1–4: Perfect Match, Danger Zone, Social Crash, Battery Drain
16. 🎴 **Tech vs Life** card activity (pairs are dealt cards, decide, explain why; class grid on your screen)
17. 🖼️ The Multitasking Matrix
18. 📊 Which tech activity is the most distracting?
19. ↔️ What can and can't you do at the same time as using a device?
20. 🖼️ Knowing when to unplug
21. 🖼️ The Guardrails: why age limits matter
22. ⚖️ **Positive and negative** task
23. 💬 How do you decide what is important when using technology?
24. 🖼️ Achieving digital wellbeing
25. 🖼️ Master your screen time
26. 📊 How confident are you?

Skip any slide by clicking another one in the list on the left. On an iPad held upright, the list is behind the ☰ button.

## iPads

Pupils can join on iPads: scan the QR code with the Camera app, or type the address. If an iPad goes to sleep, it reconnects by itself when it wakes up. Teachers can also run the lesson from an iPad.

## Putting it online (Cloudflare, like the Games Room)

1. **GitHub**: create a new repository (for example `life-vs-tech`). Click **uploading an existing file** and drag in everything from this folder: `wrangler.jsonc`, `README.md` and the `src` and `public` folders (the `public` folder includes `lessons`, with each lesson's slide images). Commit.
2. **Cloudflare dashboard**: go to **Workers & Pages → Create → Import a repository**, choose `life-vs-tech` and click **Deploy**. Keep the default settings.
3. **Set your teacher code**: open the new worker, then **Settings → Variables and Secrets → Add**. Choose type **Secret**, name `TEACHER_CODE`, and enter your code. Save and deploy. Until you do this the code is `walden`.
4. Open the worker's address (something like `life-vs-tech.yourname.workers.dev`). Choose **I'm the teacher**, type the teacher code, and the room code appears on screen.

It runs on Cloudflare's free plan. Each lesson is its own room, and room data is deleted when you end the lesson, or automatically after 4 hours of no activity.

## Data

Pupils type first names only (for example "Amy & Leo"). Names and answers are held only for that lesson and then deleted. Nothing is stored on the laptops apart from a note that lets a pupil rejoin if they refresh the page.

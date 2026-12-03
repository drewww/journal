NOTEPAD
-------

I want to build a simple notes app for my own personal use. 

It is a tool for thinking and recording. Think of it primarily like a physical journal, where each week gets a "page." When you open the app, it opens to the current week. Within a week, it is ordered reverse chronological; today is always the "top" of the page, with prior days going down, ending with the first day of that week. Within a day, notes are hierarchical bullets. By default, root level items are "task" type bullets where with a checkbox that starts open and can be ticked off, at which point the row is struck through. Sub-bullets default to non-tasks. A bullet can be toggled between task and non-task state with cmd-enter. There are buttons and shortcuts for tabbing back to prior weeks.

The contents of a node are text-only. 

Major open questions to discuss:

1. How do we handle access? Ideally I can access it as a webapp from my phone and all my other devices. It's a single-user app, so no big auth needs. Should this be hosted on some public hosting service like a vercel-equivalent? 
2. How do we store the data? It's slightly more complex than just raw text, with the task state. I can also imagine desiring more metadata about each node over time, like create/edit time. Also, it's not crazy to think HTML would be useful because bold/italics, and links would be really useful. But nothing beyond that; no images.
3. How do we sync across devices? That implies some sort of data store. I'd like to keep it simple. Something as close to raw text is helpful. Since it's single-user, we can sort of ad hoc assume there are not multiple people accessing any file at once. Does that make flat files viable?
4. Given these answers, what tech stack makes sense?
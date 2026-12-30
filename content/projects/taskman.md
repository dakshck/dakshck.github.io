# Taskman

A terminal task manager written in C. Add tasks, mark them complete, and pick up where you left off the next time you open it.

![Taskman showing its task list and menu](/images/taskman.webp)

## How it works

Each task has an **ID, a title and a completion flag**. The terminal menu lets you add tasks and mark them complete.

Taskman keeps the records in a dynamically allocated array. When the array fills up, it doubles its capacity with `realloc`. Deleting a task moves the remaining records down one place.

## Keeping tasks between sessions

Taskman writes those three fields to `tasklog.txt`, separated by pipes. On startup, it reads the file back into memory so you can continue with the same list.

> The list exists in memory while the program runs. The file is what carries it into the next session.

## Organising the program

The menu, input handling, task operations and file storage each have their own source files. **CMake** builds them into one executable.

That structure gave me a small project in which to work with arrays, allocation, file I/O and the boundaries between source files.

## Source

[Source on GitHub](https://github.com/dakshck/taskman)

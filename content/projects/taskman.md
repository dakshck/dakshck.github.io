# Taskman

A terminal task manager written in C. Add tasks, mark them complete, and pick up where you left off the next time you open it.

![Taskman showing its task list and menu](/images/taskman.webp)

## How it works

Each task has an ID, a title and a completion flag. Taskman keeps the tasks in a dynamically allocated array. When the array fills up, it doubles its capacity with `realloc`. Deleting a task moves the remaining records down one place.

Between sessions, Taskman stores the three fields in `tasklog.txt`, separated by pipes. On startup it reads the file back into memory.

The menu, input handling, task operations and file storage each have their own source files. CMake builds them into one executable.

[Source on GitHub](https://github.com/dakshck/taskman)

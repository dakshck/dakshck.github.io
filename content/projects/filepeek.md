# Filepeek

A small Linux command-line tool written in C. Give it a regular file and it prints the name, size, permissions and last modification time.

## What it shows

Filepeek prints a file’s **name, size, permissions and last modification time** in the terminal. The permissions use octal notation, and the timestamp uses local time.

## Looking at the metadata

The program calls `stat` to get the file’s metadata and checks that it is a regular file before displaying the result. That small sequence connects a command-line argument to the information Linux keeps about a file.

### Handling the input

A filename can begin with a dash. Filepeek accepts `--` before the filename so it can tell where options end and the path begins. When it cannot inspect a file, it returns an error.

## Source

Written in **C** for Linux, using the POSIX file interface.

[Source on GitHub](https://github.com/dakshck/filepeek)

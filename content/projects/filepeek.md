# Filepeek

A small Linux command-line tool written in C. Give it a regular file and it prints the name, size, permissions and last modification time.

Filepeek gets the metadata with `stat`, checks the file type, then formats the permissions in octal and the timestamp in local time. It accepts `--` before filenames that start with a dash and returns an error when it can’t inspect a file.

[Source on GitHub](https://github.com/dakshck/filepeek)

TEST REPORT: editor and portfolio preview (commit 2f63d62)
Tested in Safari on Mac, opened from local files, using test data.

PASSED
- Save and refresh keeps all fields (profile, skills, project)
- Editor data appears in the preview (name, initials, major,
  intro, about, skills, project card, education)
- HTML typed into the name (<b>test</b>) shows as plain text
- A javascript: project link is rejected (no link rendered)
- A normal https project link renders as "View project" and works

CONFIRMED BUGS
1. [Medium] Wrong status message after refresh. The save message
   says to refresh and check, but after refreshing the page says
   "Editor ready. Fill out your details..." even though the draft
   loaded. Cause: the last line of editor.js overwrites the
   "Your saved draft has been loaded" message.
2. [Medium] Spaces-only name is accepted. The required check passes
   spaces, they are trimmed on save, and the preview shows "Your
   name" (initials "YN") and drops the major. Suggested fix: check
   the trimmed value before saving and show an error.
3. [Medium] Preview does not save first. Clicking Preview with
   unsaved edits shows the old draft with no warning. Suggested
   fix: save when Preview is clicked, or warn the user.
4. [Medium] Graduation date: Safari shows a plain text box, not a
   month picker. Only 2027-05 works, with no format hint.
5. [Low] Line breaks are lost. Text typed on two lines in About me
   shows as one line in the preview. Suggested fix: add
   white-space: pre-line to the paragraph styles.
6. [Low] Branding mismatch: "Portfolio Bros" in the editor,
   "RIC Portfolios" in the preview, "RIC Student Portfolios" in
   the footers. The nav links also differ.
7. [Low] "Rhode Island College" is hardcoded in the preview banner
   and Education section.
8. [Low] Avatar shows "<" for a single-word name that starts with
   a symbol (initials come from the first character of each word).

SUGGESTION
- Project links open in the same tab and replace the portfolio.
  Consider target="_blank" with rel="noopener noreferrer".

NOT YET TESTED
- Save button color contrast, other browsers (Chrome, Firefox)

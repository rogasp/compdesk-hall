// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Everything that can be wrong in the hall when this program follows JudoShiai (R7.13): one code
 * each, the cause in plain words and what to do. The status page, the check, the log and
 * docs/faults.md all use this table.
 */
export const FAULTS = {
  "NET-1": ["This computer is not on any network.", "Connect it to the same network as JudoShiai, by cable if you can."],
  "JS-1": ["JudoShiai was not found on the network.", "Start JudoShiai. If it is running, see that both computers are on the same network, and not on a guest network. You can also type its address under Settings."],
  "JS-2": ["JudoShiai was found, but a firewall stops us.", "On the computer with JudoShiai, allow JudoShiai in the firewall for this kind of network."],
  "JS-3": ["JudoShiai was found, but the part of it that answers questions is closed.", "Only one JudoShiai can run on that computer. Close the others and start JudoShiai again."],
  "JS-4": ["JudoShiai wants a password, and the one we have is wrong or missing.", "Type JudoShiai's password under Settings. It is the one set in JudoShiai's own menu."],
  "JS-5": ["This version of JudoShiai does not answer the way we need.", "Install JudoShiai 4.4.2."],
  "JS-6": ["JudoShiai has stopped answering.", "See that JudoShiai still runs and that its computer is awake and on the network. We go on by ourselves when it answers."],
  "JS-7": ["JudoShiai is busy and does not answer in time.", "See if a window in JudoShiai waits for an answer. We ask again by ourselves."],
  "JS-8": ["Another competition is open in JudoShiai. Nothing of it is shown or sent.", "Open the right competition in JudoShiai again, or choose on this page to show the one that is open."],
  "JS-9": ["We cannot see which order JudoShiai gives in a pool, so its places are not on the live page.", "Read the places in JudoShiai. Save an error report and send it to us."],
  "TIMER-1": ["No JudoTimer was found for this mat.", "Start JudoTimer on the mat's computer and set the mat's number in it. It must not be set as a slave."],
  "TIMER-2": ["JudoTimer was found, but a firewall stops us.", "On the mat's computer, allow JudoTimer in the firewall for this kind of network."],
  "TIMER-3": ["JudoTimer was found, but the part of it that others can follow is closed.", "Only one JudoTimer can run on that computer. Close the others and start JudoTimer again."],
  "TIMER-4": ["This version of JudoTimer speaks in a way we do not know.", "Install JudoTimer 4.4.2, or a newer version of this program."],
  "TIMER-5": ["All four listener places on this JudoTimer are taken.", "Close one of the mat's extra displays (a JudoTimer set as slave, or a web page that shows the timer)."],
  "TIMER-6": ["The signal from JudoTimer is lost. The stream shows no score meanwhile.", "See that the mat's computer is awake and on the network. We go on by ourselves when it is back."],
  "TIMER-7": ["Two JudoTimers have this mat's number.", "Set the right mat number in one of them, or set it as a slave."],
  "TIMER-8": ["A JudoTimer was found that does not say which mat it is for.", "Choose the mat in that JudoTimer's own menu, also if it was given when the timer was started. You can also type the timer's address under Settings."],
  "STRIP-1": ["The stream pages could not start: another program on this computer uses their port.", "Close the other program, or start this one with another --strip-port."],
  "DISK-1": ["This computer cannot save files for the program.", "Free some space on the disk, and see that the program may write in its data folder."],
  "HIDE-1": ["The list of hidden persons cannot be read. Nobody's name is shown until you have looked at it.", "Open Hide a person on this page and make the list again."],
  "HIDE-2": ["The choice of dark categories cannot be read. The picture is dark in every match until you have chosen again.", "Open Stream on this page and choose the categories again."],
  "NET-2": ["There is no internet here.", "The stream strip works without it."],
  "CLOUD-2": ["The pairing with CompDesk has ended.", "Make a new pairing code for the competition in CompDesk and type it on this page. The stream strip works without it."],
  "CLOUD-3": ["The competition in CompDesk is not set to follow JudoShiai.", "Turn it on in CompDesk. We go on by ourselves within a minute. The stream strip works without it."],
  "CLOUD-4": ["CompDesk could not read one of the categories. The others are sent as usual.", "Save an error report and send it to us."],
  "CLOUD-1": ["The internet works, but CompDesk does not answer.", "Try again in a few minutes. The stream strip works without it."],
} as const satisfies Record<string, readonly [cause: string, remedy: string]>;
export type Code = keyof typeof FAULTS;
export const isCode = (x: string): x is Code => Object.hasOwn(FAULTS, x);

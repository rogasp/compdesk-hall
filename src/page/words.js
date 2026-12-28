// SPDX-License-Identifier: GPL-3.0-or-later
/** The words the program itself puts on the stream. */
export const WORDS = {
  en: { mat: "Mat", next: "Next match", winner: "Winner", white: "White", blue: "Blue", now: "In progress", score: "Score at full time", rest: "Rest time", soon: "Back soon", hidden: "Participant", dark: "The organiser has chosen not to show the picture right now" },
  sv: { mat: "Matta", next: "Nästa match", winner: "Vinnare", white: "Vit", blue: "Blå", now: "Pågår", score: "Poäng vid full tid", rest: "Vilotid", soon: "Vi är strax tillbaka", hidden: "Deltagare", dark: "Arrangören har valt att inte visa bilden just nu" },
  de: { mat: "Matte", next: "Nächster Kampf", winner: "Sieger", white: "Weiß", blue: "Blau", now: "Läuft", score: "Wertung bei Kampfende", rest: "Ruhezeit", soon: "Gleich geht es weiter", hidden: "Teilnehmende Person", dark: "Der Veranstalter zeigt das Bild im Moment nicht" },
  fr: { mat: "Tapis", next: "Combat suivant", winner: "Vainqueur", white: "Blanc", blue: "Bleu", now: "En cours", score: "Score à la fin du temps", rest: "Temps de repos", soon: "De retour bientôt", hidden: "Participant", dark: "L'organisateur a choisi de ne pas montrer l'image pour le moment" },
  es: { mat: "Tatami", next: "Siguiente combate", winner: "Ganador", white: "Blanco", blue: "Azul", now: "En curso", score: "Puntuación al final", rest: "Tiempo de descanso", soon: "Volvemos enseguida", hidden: "Participante", dark: "La organización ha decidido no mostrar la imagen en este momento" },
};
export const HOW = { ippon: "Ippon", "hansoku-make": "Hansoku-make", "golden-score": "Golden score", hantei: "Hantei" };
export const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

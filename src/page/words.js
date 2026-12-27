// SPDX-License-Identifier: GPL-3.0-or-later
/** The words the program itself puts on the stream. */
export const WORDS = {
  en: { mat: "Mat", next: "Next match", winner: "Winner", white: "White", blue: "Blue", now: "In progress", score: "Score at full time", rest: "Rest time", soon: "Back soon" },
  sv: { mat: "Matta", next: "Nästa match", winner: "Vinnare", white: "Vit", blue: "Blå", now: "Pågår", score: "Poäng vid full tid", rest: "Vilotid", soon: "Vi är strax tillbaka" },
  de: { mat: "Matte", next: "Nächster Kampf", winner: "Sieger", white: "Weiß", blue: "Blau", now: "Läuft", score: "Wertung bei Kampfende", rest: "Ruhezeit", soon: "Gleich geht es weiter" },
  fr: { mat: "Tapis", next: "Combat suivant", winner: "Vainqueur", white: "Blanc", blue: "Bleu", now: "En cours", score: "Score à la fin du temps", rest: "Temps de repos", soon: "De retour bientôt" },
  es: { mat: "Tatami", next: "Siguiente combate", winner: "Ganador", white: "Blanco", blue: "Azul", now: "En curso", score: "Puntuación al final", rest: "Tiempo de descanso", soon: "Volvemos enseguida" },
};
export const HOW = { ippon: "Ippon", "hansoku-make": "Hansoku-make", "golden-score": "Golden score", hantei: "Hantei" };
export const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** New transmissions for the mechanics implemented in this edition. */
export const OPENING_STORY = {
  id: "opening",
  kicker: "KOULES II / AN ORBITAL INCIDENT",
  title: "An unreasonable little war.",
  continueLabel: "Enter the hangar →",
  paragraphs: [
    "Earth’s last fuel shipment has vanished. In its place: a politely worded invoice from the Dark Applepolisher.",
    "His Koules fleet has arrived to collect the balance. Their negotiation strategy is to run into things until those things leave.",
    "Earth has sent its smallest ship, its least expensive pilots, and absolutely no insurance.",
    "Clear the sectors. Try not to become part of the scenery.",
    "Flight control wishes you a safe journey. Flight control has now disconnected.",
  ],
};

const SECTOR_STORIES = new Map([
  [1, {
    title: "Flight school is closed.",
    paragraphs: [
      "Congratulations. Your training has been replaced by this transmission.",
      "Up gives thrust. Left and right turn. Down flips your ship and fires the engine. Release thrust to settle; brake when your confidence exceeds your ability.",
      "Push the balls out. Stay away from walls and black holes. The repair department has requested that you stop existing near either.",
    ],
  }],
  [3, {
    title: "Deserters welcome.",
    paragraphs: [
      "Some Koules have reconsidered their career choices. You may have noticed a few green and blue faces in the crowd.",
      "They have also reconsidered their targets. Deserters attack both your ship and ordinary Koules. Their old colleagues divide their attention between you and the deserters. Nobody here is fully on your side.",
      "The green ones give your ship more acceleration. The blue ones bring extra mass: stronger shoves, less recoil.",
      "Send them into a wall or a black hole to claim what they carry. The last one to give them a shove gets the delivery. Friendship has a short warranty.",
      "Their old colleagues have noticed. Ordinary Koules hunt the deserters, too. If a Koule lands the last shove before a deserter is destroyed, it inherits the bonus and wears the colors next. Try to collect before the office politics catch up.",
    ],
  }],
  [7, {
    title: "The empty parts bite.",
    paragraphs: [
      "Navigation has approved this region for black-hole formation. Nobody remembers asking navigation.",
      "From this sector, holes can join the reinforcements. Well-equipped crews may find one already waiting. A warning ring marks later arrivals. Move clear before one forms.",
      "Holes do not pull you in. They wait for you to make your own arrangements. Lead the pursuing balls toward one, then take a different route yourself.",
    ],
  }],
  [10, {
    title: "The weight of the job.",
    paragraphs: [
      "Flight control has reviewed your progress and promoted you to the same job, farther from home.",
      "Keep an eye out for your green and blue acquaintances. The crew’s score and lives are shared; each pilot’s improvements are their own.",
      "Keep at least one ship flying. Losing the last one also loses the crew’s upgrades. Accounting calls this a fresh start.",
    ],
  }],
  [20, {
    title: "Still on the line.",
    paragraphs: [
      "The Dark Applepolisher has doubled the invoice. Earth has forwarded it to an address that does not exist.",
      "You have lasted longer than the original flight plan, the backup flight plan, and the person who wrote them.",
      "Keep your upgrades. Watch your recoil. There is still room in the universe for a very small ship.",
    ],
  }],
  [30, {
    title: "Please hold.",
    paragraphs: [
      "Your call is important to flight control. All available operators are currently hiding under their desks.",
      "By now, you know the procedure: turn, thrust, leave room to stop. Repeat until the sector contains fewer opinions.",
      "Thank you for your patience. Please continue surviving after the tone.",
    ],
  }],
]);

const HEAVY_STORY = {
  title: "Heavy company.",
  paragraphs: [
    "The Dark Applepolisher has sent heavy balls. They are bigger, harder to shove, and unimpressed by your previous achievements.",
    "Heavy balls can now join delayed reinforcements. Well-equipped crews may find one in the starting formation. Watch the gold arrival rings for more company. Your mass upgrades will help, but mind the recoil.",
    "Clear the sector quickly. The enemy’s idea of a fair fight is to send another meeting invitation.",
  ],
};

export function getSectorStory(level, playerCount = 1) {
  const heavySector = playerCount === 1 ? 14 : 12;
  const story = level === heavySector ? HEAVY_STORY : level === 91 ? {
    title: "The welcoming committee.",
    paragraphs: [
      "Heavy balls have stopped waiting for an invitation. They now join every starting formation, whatever upgrades you carry.",
      "You know their weight by now. Keep your upgrades, leave room behind you, and make the first shove count.",
    ],
  } : SECTOR_STORIES.get(level);
  return story ? {
    id: `sector-${level}`,
    kicker: `FLIGHT CONTROL / SECTOR ${String(level).padStart(2, "0")}`,
    continueLabel: "Begin sector →",
    ...story,
  } : null;
}

export function storyDuration(story) {
  const words = story.paragraphs.join(" ").split(/\s+/).length;
  return Math.max(12000, Math.min(42000, words / 170 * 60000 + 5000));
}

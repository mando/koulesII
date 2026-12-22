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
      "Point and go: your ship faces whichever way you press, diagonals included, and fires its engine while you hold. Release to settle; brake when your confidence exceeds your ability. Purists can choose rotate steering from the menu.",
      "Push the balls out. Stay away from walls and black holes. The repair department has requested that you stop existing near either.",
      "You have five ships per sector. Each new one arrives shielded: the Koules ignore it until you fire the engine. Lose all five and flight control bills you for the sector.",
    ],
  }],
  [3, {
    title: "Returns department.",
    paragraphs: [
      "Not every Koule takes the wall gracefully. Some bounce back green or blue, still chasing you and now carrying spare parts.",
      "Touch one to collect. Green brings more acceleration. Blue brings extra mass: stronger shoves, less recoil.",
      "A collected Koule goes back to ordinary work. It still has to leave the sector, and it may come back colored again.",
      "Upgrades last until the sector ends. Flight control calls this a loan.",
    ],
  }],
  [7, {
    title: "The empty parts bite.",
    paragraphs: [
      "Navigation has approved this region for black-hole formation. Nobody remembers asking navigation.",
      "From this sector, holes can join the reinforcements. A warning ring marks each arrival. Move clear before one forms.",
      "Holes do not pull you in. They wait for you to make your own arrangements. Lead the pursuing balls toward one, then take a different route yourself.",
    ],
  }],
  [10, {
    title: "The weight of the job.",
    paragraphs: [
      "Flight control has reviewed your progress and promoted you to the same job, farther from home.",
      "Keep an eye out for your green and blue acquaintances. The crew shares one score. Each pilot keeps their own five ships and their own improvements.",
      "Keep someone flying. When every ship is gone, the whole crew flies the sector again. Every sector starts you fresh. Accounting calls this efficiency.",
    ],
  }],
  [20, {
    title: "Still on the line.",
    paragraphs: [
      "The Dark Applepolisher has doubled the invoice. Earth has forwarded it to an address that does not exist.",
      "You have lasted longer than the original flight plan, the backup flight plan, and the person who wrote them.",
      "Grab what bounces back. Watch your recoil. There is still room in the universe for a very small ship.",
    ],
  }],
  [21, {
    title: "Something new in the dark.",
    paragraphs: [
      "The Koules are not stupid. They have developed a hole that pulls, and they have started deploying it.",
      "Magnetic holes arrive in blue rings. They drag every ship toward them, harder the closer you get, up to most of your engine’s thrust. Koules do not feel the pull. Neither does a ship that has not yet fired its engine.",
      "Each one collapses after swallowing a single thing. Feed it a ball and the problem goes away. Feed it yourself and so do you.",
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
  [32, {
    title: "Manners.",
    paragraphs: [
      "The Koules have more hidden qualities. When they are in danger, they spit at you, and the spit sticks.",
      "A ball you touch may tie itself to your ship with a line of spit. The line is a spring: it hauls the ball back when you pull away and shoves it off when you crowd it.",
      "Swing a tied ball into a wall and the line goes with it. Medical asks that you not be sick on the controls.",
    ],
  }],
  [41, {
    title: "Subway.",
    paragraphs: [
      "Earth’s power reserves are nearly exhausted. An underground organization called SUBWAY has stepped in to help, mostly by helping itself.",
      "From the next sector, SUBWAY thieves ride in red letter balls. Touch one and it takes every upgrade you carry, a little acceleration besides, and 30 points for the trouble.",
      "Avoid red. Flight control cannot stress this enough.",
    ],
  }],
  [51, {
    title: "Lost and found.",
    paragraphs: [
      "SUBWAY’s competitors on the surface have developed a method that persuades a thief to give back everything it has stolen. Flight control has asked not to know the details.",
      "Knock a red thief into a wall and it comes back gold. Gold balls also turn up on their own once reinforcements start. Touch one for 30 points and a random share of the goods: up to four green upgrades and up to nine blue ones.",
      "Technical note: the method is based on the lost+found directory.",
    ],
  }],
  [61, {
    title: "Professional courtesy.",
    paragraphs: [
      "Earth’s scientists have finally stolen SUBWAY’s equipment. They describe this as research.",
      "From the next sector, violet letter balls carry the thief toolkit: 30 points, and your cockpit glows violet. The next heavy ball you touch hands you its extra weight. Touch another pilot instead and you take their upgrades; if they are armed too, you swap masses.",
      "One theft per toolkit. Stealing from your own crew is legal, technically.",
    ],
  }],
  [71, {
    title: "Under review.",
    paragraphs: [
      "The Koules have sent inspectors to monitor your actions. They carry clipboards and cannot be argued with.",
      "An inspector does not chase you, and ships cannot push it: ram one and it stays put while you bounce back the way you came, twice as fast.",
      "Balls push inspectors just fine. Knock Koules into one until it reaches a wall or a hole. The sector is not clear while an inspector remains.",
    ],
  }],
  [81, {
    kicker: "FLIGHT CONTROL / DANGER",
    title: "Containment breach.",
    paragraphs: [
      "Earth’s scientists have been working on a very dangerous virus. By a small mistake, they left the laboratory open and released the lunatics.",
      "From the next sector, lunatics hunt you like Koules, but they do not bounce. A lunatic shoves whatever it touches and follows it in to shove again. Extra mass will not help you hold your ground.",
      "Lead one into a wall or a hole, then get out of the way. Beware: lunatics are extremely dangerous.",
    ],
  }],
  [100, {
    title: "The main base.",
    paragraphs: [
      "Very well. You have destroyed most of the Koules fleet. Flight control would like to take the credit.",
      "This is the main base. Your goal is to destroy the Mighty Mega Super Ultra HEAVY Dark Applepolisher.",
      "It is far too heavy to shove with an ordinary ship: touch it and you will bounce clear across the sector. Balls that hit it fly into the walls and come back as letters. Collect blue ones until you are heavy enough, then push it into a wall.",
      "Holes will not take it, and the balls keep coming. This is the last invoice.",
    ],
  }],
]);

export const FINALE_STORY = {
  id: "finale",
  kicker: "FLIGHT CONTROL / FINAL TRANSMISSION",
  title: "Mission complete.",
  continueLabel: "Close the file →",
  paragraphs: [
    "Congratulations. The death of the Dark Applepolisher has caused the end of the whole Koules civilization.",
    "Millions of innocent Koules have been lost in the chaos. Flight control has reviewed the footage and would like to distance itself from you.",
    "Earth’s fuel shipment has been recovered. The invoice has been marked paid.",
    "Thank you for flying KoulesII.",
  ],
};

const HEAVY_STORY = {
  title: "Heavy company.",
  paragraphs: [
    "The Dark Applepolisher has sent heavy balls. They are bigger, harder to shove, and unimpressed by your previous achievements.",
    "Heavy balls can now join delayed reinforcements. Watch the gold arrival rings for company. Blue upgrades will help, but mind the recoil.",
    "Clear the sector quickly. The enemy’s idea of a fair fight is to send another meeting invitation.",
  ],
};

export function getSectorStory(level, playerCount = 1) {
  const heavySector = playerCount === 1 ? 14 : 12;
  const story = level === heavySector ? HEAVY_STORY : level === 91 ? {
    title: "The welcoming committee.",
    paragraphs: [
      "Heavy balls have stopped waiting for an invitation. They now join every starting formation.",
      "You know their weight by now. Collect early, leave room behind you, and make the first shove count.",
    ],
  } : SECTOR_STORIES.get(level);
  return story ? {
    id: `sector-${level}`,
    continueLabel: "Begin sector →",
    ...story,
    kicker: `${story.kicker ?? "FLIGHT CONTROL"} / SECTOR ${String(level).padStart(2, "0")}`,
  } : null;
}

export function storyDuration(story) {
  const words = story.paragraphs.join(" ").split(/\s+/).length;
  return Math.max(12000, Math.min(42000, words / 170 * 60000 + 5000));
}

/**
 * Names on the leaderboard are made up, never typed: an adjective, a noun and
 * a number, such as "Brisk Heron 42". So there's nothing offensive to
 * moderate or report, and a name says nothing about who the player is.
 */
const ADJECTIVES = (
  'Agile Amber Azure Bold Brave Breezy Bright Brisk Calm Clever Coral Cosmic ' +
  'Crafty Crimson Daring Dapper Dashing Eager Fearless Gallant Gentle Golden ' +
  'Happy Ivory Jade Jolly Keen Lively Lucky Mellow Merry Mighty Nimble Noble ' +
  'Plucky Polished Quick Quiet Radiant Rapid Royal Ruby Sharp Silver Smooth ' +
  'Snappy Spirited Spry Steady Stellar Sturdy Sunny Teal Tidy Velvet Vivid Witty ' +
  'Zesty Swift Sparkling'
).split(' ');

const NOUNS = (
  'Anchor Badger Bison Breeze Cedar Cheetah Comet Compass Crane Dolphin Echo ' +
  'Falcon Fox Gecko Hare Harbor Heron Ibex Kestrel Koala Lantern Leopard Lotus ' +
  'Lynx Mango Maple Marble Meteor Monsoon Moose Nebula Orbit Otter Owl Panda ' +
  'Parrot Peacock Pebble Pepper Pixel Quasar Raven River Robin Rocket Saffron ' +
  'Sparrow Striker Summit Swan Tempo Thunder Tiger Walrus Willow Yak Zebra Kite ' +
  'Puffin Cardamom'
).split(' ');

const pick = <T>(list: readonly T[], random: () => number): T =>
  list[Math.floor(random() * list.length)] ?? (list[0] as T);

/**
 * A new name. `digits` sets the number's size: two at first, more if the
 * name turns out to be taken.
 */
export function randomName(random: () => number, digits = 2): string {
  const low = 10 ** (digits - 1);
  const number = low + Math.floor(random() * (9 * low));
  return `${pick(ADJECTIVES, random)} ${pick(NOUNS, random)} ${String(number)}`;
}

/** What a made-up name looks like, for checking messages. */
export const NAME_PATTERN = /^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]{1,5}$/;

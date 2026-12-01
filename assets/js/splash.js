const CHERRI_SPLASHES = [
  "wsp",
  "made by x8r",
  "im hungry",
  "w speed",
  "scramjet > ultraviolet",
  "social stuff coming soon",
  "penguins :thumbs-up:",
  "plz star",
  "sock",
  "sdakjlfhaskdfg",
  "#CherriTeam",
  "1 2 skip a few",
  ":broken-heart: :wilted-rose:",
  "canceled due to the rain :(",
  "keep this lwk",
  "dont share too much!",
  "microwaves don't actually add radiation",
  "certified goofy",
  "loading...",
  "alt + f4 to end your filter trust",
  "today is tuesday (probably)",
  "approved by 0 fda members",
  "i forgor",
  "beuh no bing",
  "better than study hall",
  "banana mode",
  "my dog ate my homework",
  "\"As you can see, I am getting robbed\"",
  "the f students are NOT inventors twin",
  "the way you read this is so tuff twin",
  "consider touching grass?",
  "free snacks at level 10",
  "____",
  "<!DOCTYPE javascript>",
  "moar",
  "doot doot",
  "six seven twin",
  "who ate the server",
  "ok maybe i lied",
  "\"Max what is this...depressing bean?\"",
  "keyboard go brrr",
  "a sticky touchpad, you have",
  "made with -12% effort",
  "i know it, but i just can't prove it",
  "*insert doakes edit here*",
  "powered by...uh...potatoes",
  "very average",
  "look behind you",
  "crunchy code",
  "wow such splash",
  "who unplugged the internet",
  "taste the spaghetti code",
  "100% organic",
  "wait this isn't math class",
  "go back to monomials",
  "NO DONT RELOAD ON ME",
  "highly flammable",
  "the all new iphone 234 pro max ultra thin air",
  "beta version forever",
  "system wobble",
  "don't wiggle your ram",
  "Some people might think",
  "ignore the smoke",
  "\"FIRST ZERO C*KE\"",
  "built in the dark",
  "fresh out of the oven",
  "i am self aware",
  "asdf",
  "404",
  "dont. press. the. button.",
  { prefix: "Also try ", linkText: "VAPOR!", href: "https://vapor.my/" },
  "Also try ROPAV!",
  "dont report bugs they make me feel bad",
  "i know why you're here...",
  "welcome back",
  { prefix: "", linkText: "youtube.com", href: "https://youtube.com" },
  "try { goOutside() } catch (e) { console.log('chronically online user detected') }",
  "nothing is real. this is a simulation",
  "so how was your day?",
];

window.initCherriSplash = function initCherriSplash() {
  const splashTextEl = document.getElementById("splash");
  if (!splashTextEl) return;

  const entry = CHERRI_SPLASHES[Math.floor(Math.random() * CHERRI_SPLASHES.length)];
  splashTextEl.textContent = "";

  if (typeof entry === "string") {
    splashTextEl.textContent = entry;
    return;
  }

  if (entry.prefix) {
    splashTextEl.appendChild(document.createTextNode(entry.prefix));
  }
  const link = document.createElement("a");
  link.href = entry.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = entry.linkText;
  splashTextEl.appendChild(link);
};

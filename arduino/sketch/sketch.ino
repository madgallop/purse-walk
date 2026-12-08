#include <LiquidCrystal.h>
#include <Arduino_RouterBridge.h>   // sends readings to the Python logger

LiquidCrystal lcd(7, 8, 9, 10, 11, 12); // RS, E, D4, D5, D6, D7

// =====================================================================
// HOW THE SENSOR WORKS
// The Grove GSR sends a tiny current through your skin. Sweat carries it
// more easily, so:
//   raw reading goes DOWN -> more sweat -> higher CONDUCTANCE (sweat score)
// The raw number (0-1023) is only a needle position: it depends on the
// sensor's screw setting and isn't evenly spaced. So every decision below
// (which animal, calm/stressed) uses CONDUCTANCE in microsiemens (uS),
// compared as a % against your OWN recent normal. Same rule for everyone.
// =====================================================================

// ---------- Settings you can change ----------
const int GSR_PIN = A0;

// Calibration: 15 seconds, one reading every 3 seconds (5 readings)
const unsigned long CALIBRATE_MS = 15000;
const unsigned long CAL_READ_EVERY_MS = 3000;

// Which animal you get, from your resting sweat score at calibration (uS).
// (Conductance doesn't shift when someone turns the sensor's screw,
//  as long as GSR_CAL below is right.)
const float GERBIL_ABOVE_US = 20.0;    // sweatier than 20 uS -> gerbil
const float TURTLE_BELOW_US = 8.0;     // drier than 8 uS     -> turtle
                                       // in between          -> bunny

// Mood check: one reading per second, average of the last 3,
// compared against a slowly moving baseline
const unsigned long READ_EVERY_MS = 1000;
const int AVG_COUNT = 3;
const float BASELINE_SECONDS = 60.0;   // how slowly the baseline follows you
                                       // (bigger = slower, ignores more drift)
const float STRESS_RISE_PCT = 10.0;    // sweat score 10% ABOVE your normal = stressed
const float CALM_DROP_PCT = 5.0;       // sweat score 5% BELOW your normal  = calm
// To leave a mood, the change has to fall back to half its threshold.
// That stops the animal flickering between moods.

const unsigned long ANIMAL_MS = 20000; // 20 seconds of animal
const unsigned long TITLE_MS = 10000;  // 10 seconds of title
const int TITLE_ON_MS = 1000;          // words visible for 1 second
const int TITLE_OFF_MS = 500;          // then gone for half a second

const int BUNNY_TICK_MS = 400;         // bigger number = slower
const int TURTLE_TICK_MS = 600;
const int GERBIL_TICK_MS = 300;
const int GERBIL_STRESSED_TICK_MS = 150;
const float CALM_SLOWDOWN = 2.0;       // calm mode moves this many times slower

// For converting readings to conductance (Grove GSR formula).
// MUST equal the raw reading with NO fingers on the pads. Re-measure it
// whenever anyone turns the sensor's little screw. It is saved with every
// walk (gsr_cal column) so walks with different settings can be told apart.
//   Dec 1, 2026: 600     Dec 2-7, 2026: 544     Dec 8, 2026 onwards: 653
const float GSR_CAL = 653.0;
// ---------------------------------------------

enum Animal { BUNNY, TURTLE, GERBIL };
enum Mood { CALM, NORMAL, STRESSED };

// ----- Bunny (2 characters wide, uses all 8 custom slots) -----
byte sitL[8]    = {0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b01111,0b00110};
byte sitR[8]    = {0b11011,0b11011,0b11111,0b10101,0b11011,0b11111,0b01110,0b00000};
byte leapL[8]   = {0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b10011,0b00001};
byte leapR[8]   = {0b11011,0b11011,0b11111,0b10101,0b11011,0b11111,0b01110,0b00000};
byte scaredL[8] = {0b00000,0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b01110};
byte scaredR[8] = {0b00000,0b00000,0b11011,0b11111,0b10101,0b10101,0b11011,0b01110};
byte hole[8]    = {0b00000,0b00000,0b00000,0b00000,0b00000,0b01110,0b11111,0b01110};
byte dirt[8]    = {0b00000,0b00100,0b10000,0b00010,0b01000,0b00001,0b00000,0b00000};
const int SIT = 0, LEAP = 2, SCARED = 4, HOLE = 6, DIRT = 7;

// ----- Turtle and gerbil (3 characters wide, swapped into slots 0-2) -----
byte TURTLE_A[3][8] = {
  {0b00000,0b00011,0b00111,0b01111,0b11111,0b01111,0b00111,0b00110},
  {0b00000,0b11110,0b11111,0b11111,0b11111,0b11111,0b00001,0b00000},
  {0b00000,0b00000,0b00000,0b10111,0b10101,0b11011,0b11000,0b11000}
};

byte TURTLE_B[3][8] = {
  {0b00000,0b00011,0b00111,0b01111,0b11111,0b01111,0b00011,0b00011},
  {0b00000,0b11110,0b11111,0b11111,0b11111,0b11111,0b10011,0b00001},
  {0b00000,0b00000,0b00000,0b10111,0b10101,0b11011,0b10000,0b10000}
};

byte TURTLE_SHELL[3][8] = {
  {0b00000,0b00000,0b00000,0b00001,0b00011,0b00111,0b00111,0b00000},
  {0b00000,0b00000,0b00000,0b11111,0b11111,0b11111,0b11111,0b00000},
  {0b00000,0b00000,0b00000,0b00000,0b10000,0b11000,0b11000,0b00000}
};

byte TURTLE_PEEK[3][8] = {
  {0b00000,0b00000,0b00011,0b00111,0b01111,0b11111,0b01111,0b00110},
  {0b00000,0b00000,0b11110,0b11111,0b11111,0b11111,0b11111,0b00000},
  {0b00000,0b00000,0b00000,0b00000,0b10110,0b10101,0b11011,0b11000}
};

byte GERBIL_A[3][8] = {
  {0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00000},
  {0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b01000},
  {0b00000,0b11000,0b11110,0b11011,0b11110,0b11110,0b11010,0b10000}
};

byte GERBIL_B[3][8] = {
  {0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00010},
  {0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b00000},
  {0b00000,0b11000,0b11110,0b11011,0b11110,0b11110,0b00000,0b01000}
};

byte GERBIL_S[3][8] = {
  {0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00000},
  {0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b01000},
  {0b10000,0b11000,0b11110,0b10011,0b10110,0b11110,0b11010,0b10000}
};

// ---------- State ----------
float calBaseline = 0;                 // from calibration, picks the animal
float baseline = 0;                    // moving baseline, used for moods
Mood mood = NORMAL;
bool stressed = false;                 // shortcut: mood == STRESSED

float recent[AVG_COUNT];
int numRecent = 0, nextSlot = 0;
unsigned long lastReadAt = 0;
unsigned long animalStartMs = 0;       // time zero for the logger

int animal = BUNNY;
bool showTitle = false;
unsigned long phaseStart = 0;

enum BunnyState { B_HOP, B_SHAKE, B_RUN, B_DIG, B_HIDDEN };
enum TurtleState { T_WALK, T_HIDDEN, T_PEEK };

BunnyState bState = B_HOP;
TurtleState tState = T_WALK;

int col = -1, counter = 0, frameNo = 0, gerbilRow = 1;
bool air = false;

int prevCol = 0, prevRow = 1, prevW = 2;
byte (*currentPose)[8] = nullptr;      // which 3-character pose is loaded

float readGSR() {
  long sum = 0;
  for (int i = 0; i < 20; i++) {
    sum += analogRead(GSR_PIN);
    delay(2);
  }
  return sum / 20.0;
}

// Reading (0-1023) -> skin conductance in microsiemens (the "sweat score").
// Grove: resistance = (1024 + 2*reading) * 10000 / (GSR_CAL - reading) ohms
float toConductance(float reading) {
  if (reading >= GSR_CAL) return 0;     // fingers off the pads
  float ohms = (1024.0 + 2.0 * reading) * 10000.0 / (GSR_CAL - reading);
  return 1000000.0 / ohms;
}

int pickAnimal(float conductance) {
  if (conductance > GERBIL_ABOVE_US) return GERBIL;
  if (conductance < TURTLE_BELOW_US) return TURTLE;
  return BUNNY;
}

const char* moodName(Mood m) {
  if (m == CALM) return "CALM";
  if (m == STRESSED) return "STRESSED";
  return "normal";
}

// One reading per second. Average of the last 3, turned into a sweat score,
// compared with your normal sweat score (the slowly moving baseline):
//   10% or more above -> STRESSED, 5% or more below -> CALM
void checkMood(unsigned long now) {
  if (now - lastReadAt < READ_EVERY_MS) return;
  lastReadAt = now;

  float r = readGSR();
  recent[nextSlot] = r;
  nextSlot = (nextSlot + 1) % AVG_COUNT;
  if (numRecent < AVG_COUNT) numRecent++;

  // baseline slowly follows the readings, so slow drift is ignored
  baseline += (r - baseline) / BASELINE_SECONDS;

  float sum = 0;
  for (int i = 0; i < numRecent; i++) sum += recent[i];
  float avg = sum / numRecent;
  // sweat score now vs your normal sweat score, in %
  float gFast = toConductance(avg);
  float gBase = toConductance(baseline);
  float rise  = (gBase > 0) ? (gFast - gBase) / gBase * 100.0 : 0;

  if (numRecent == AVG_COUNT && gBase > 0 && gFast > 0) {   // skip when fingers are off
    if (mood == NORMAL) {
      if (rise >= STRESS_RISE_PCT)     mood = STRESSED;
      else if (rise <= -CALM_DROP_PCT) mood = CALM;
    } else if (mood == STRESSED && rise < STRESS_RISE_PCT / 2) {
      mood = NORMAL;                   // back to normal below +5%
    } else if (mood == CALM && rise > -CALM_DROP_PCT / 2) {
      mood = NORMAL;
    }
  }
  stressed = (mood == STRESSED);

  // App Lab console (on the UNO Q, Serial goes to pins 0/1, Monitor goes to App Lab)
  Monitor.print("Raw: ");          Monitor.print(String(r, 1));
  Monitor.print("  Sweat: ");      Monitor.print(String(gFast, 2));
  Monitor.print(" uS  Normal: ");  Monitor.print(String(gBase, 2));
  Monitor.print(" uS  Change: ");  Monitor.print(String(rise, 1));
  Monitor.print("%  -> ");         Monitor.println(moodName(mood));

  // send this reading to the Python logger (saved to a CSV on the board).
  // Numbers are sent as whole numbers; the logger divides them back.
  Bridge.notify("record",
                (long)(now - animalStartMs),   // ms since animal appeared
                (long)(r * 10),                // raw reading x10
                (long)(gFast * 100),           // conductance x100
                (long)(gBase * 100),           // baseline conductance x100
                (long)(rise * 10),             // rise % x10
                (int)stressed,                 // 1 = stressed
                (int)animal,                   // 0 bunny, 1 turtle, 2 gerbil
                (long)GSR_CAL);                // sensor setting for this walk
}

// ---------- Drawing helpers ----------
void eraseOld() {
  lcd.setCursor(prevCol, prevRow);
  for (int i = 0; i < prevW; i++) lcd.print(' ');
}

void drawBunny(int c, int r, int pose) {
  lcd.setCursor(c, r);
  lcd.write((uint8_t)pose);
  lcd.write((uint8_t)(pose + 1));
  prevCol = c; prevRow = r; prevW = 2;
}

void setPose(byte pose[][8]) {
  if (currentPose == pose) return;
  currentPose = pose;
  lcd.createChar(0, pose[0]);
  lcd.createChar(1, pose[1]);
  lcd.createChar(2, pose[2]);
}

void draw3(int c, int r) {
  lcd.setCursor(c, r);
  lcd.write((uint8_t)0);
  lcd.write((uint8_t)1);
  lcd.write((uint8_t)2);
  prevCol = c; prevRow = r; prevW = 3;
}

void loadBunnyChars() {
  lcd.createChar(0, sitL);
  lcd.createChar(1, sitR);
  lcd.createChar(2, leapL);
  lcd.createChar(3, leapR);
  lcd.createChar(4, scaredL);
  lcd.createChar(5, scaredR);
  lcd.createChar(6, hole);
  lcd.createChar(7, dirt);
}

// Reset everything and set up the chosen animal
void startAnimal(int a) {
  animal = a;
  lcd.noCursor();
  lcd.clear();
  col = -1; counter = 0; frameNo = 0; gerbilRow = 1; air = false;
  bState = B_HOP;
  tState = T_WALK;
  prevCol = 0; prevRow = 1; prevW = 2;
  currentPose = nullptr;
  if (animal == BUNNY) loadBunnyChars();
}

int tickMs() {
  int ms;
  if (animal == BUNNY)       ms = BUNNY_TICK_MS;
  else if (animal == TURTLE) ms = TURTLE_TICK_MS;
  else                       ms = stressed ? GERBIL_STRESSED_TICK_MS : GERBIL_TICK_MS;
  if (mood == CALM) ms = (int)(ms * CALM_SLOWDOWN);   // calm = slower
  return ms;
}

// ---------- Bunny ----------
void bunnyTick() {
  eraseOld();
  lcd.setCursor(15, 1);
  lcd.write((uint8_t)HOLE);

  if (bState == B_HOP && stressed) { bState = B_SHAKE; counter = 0; }
  if (bState == B_HIDDEN && !stressed) { bState = B_HOP; col = -1; air = false; }

  switch (bState) {
    case B_HOP:
      col++;
      if (col > 12) col = 0;           // runs off the right, returns on the left
      air = !air;
      if (air) drawBunny(col, 0, LEAP);   // in the air, top line
      else     drawBunny(col, 1, SIT);    // landed, bottom line
      break;

    case B_SHAKE:
      drawBunny(constrain(col + (counter % 2), 0, 12), 1, SCARED);
      if (++counter >= 6) bState = B_RUN;
      break;

    case B_RUN:
      col++;
      drawBunny(col, 1, SCARED);
      if (col >= 13) { bState = B_DIG; counter = 0; }
      break;

    case B_DIG:
      drawBunny(13, 1, SCARED);
      lcd.setCursor(15, 1);
      lcd.write((uint8_t)(counter % 2 ? DIRT : HOLE));   // dirt flies
      if (++counter >= 8) bState = B_HIDDEN;
      break;

    case B_HIDDEN:
      break;
  }
}

// ---------- Turtle ----------
void turtleTick() {
  eraseOld();

  if (tState == T_WALK && stressed) tState = T_HIDDEN;
  if (tState == T_HIDDEN && !stressed) { tState = T_PEEK; counter = 0; }

  switch (tState) {
    case T_WALK:
      col++;
      if (col > 13) col = 0;
      frameNo = 1 - frameNo;
      setPose(frameNo ? TURTLE_B : TURTLE_A);
      draw3(col, 1);
      break;

    case T_HIDDEN:                      // pulled into its shell
      setPose(TURTLE_SHELL);
      draw3(max(col, 0), 1);
      break;

    case T_PEEK:                        // head comes back out
      setPose(TURTLE_PEEK);
      draw3(max(col, 0), 1);
      if (++counter >= 3) tState = T_WALK;
      break;
  }
}

// ---------- Gerbil ----------
void gerbilTick() {
  eraseOld();

  if (!stressed) {
    // scamper for 4 steps, then sniff for 2
    if (counter % 6 < 4) {
      col++;
      if (col > 13) col = 0;
      frameNo = 1 - frameNo;
      setPose(frameNo ? GERBIL_B : GERBIL_A);
    } else {
      setPose(GERBIL_A);
    }
    counter++;
    gerbilRow = 1;
    draw3(max(col, 0), gerbilRow);
  } else {
    // zoomies: fast, zigzagging between the two lines
    col += 2;
    if (col > 13) col = 0;
    gerbilRow = 1 - gerbilRow;
    setPose(GERBIL_S);
    draw3(col, gerbilRow);
  }
}

// ---------- Title ----------
// Tall PURSE: each letter is 1 column wide and 2 rows tall (top + bottom half).
// The LCD only holds 8 custom characters, so letters share pieces:
//   P and R share a top half, S and E share a top half, P and E share a plain stem bottom.
// The E's bottom bar is the LCD's own cursor underline (turned on while the title shows).
byte T_PR_TOP[8]  = {0b11110,0b10001,0b10001,0b10001,0b10001,0b10001,0b10001,0b11110};
byte T_U_TOP[8]   = {0b10001,0b10001,0b10001,0b10001,0b10001,0b10001,0b10001,0b10001};
byte T_U_BOT[8]   = {0b10001,0b10001,0b10001,0b10001,0b10001,0b10001,0b10001,0b01110};
byte T_R_BOT[8]   = {0b10100,0b10100,0b10010,0b10010,0b10001,0b10001,0b10001,0b10001};
byte T_SE_TOP[8]  = {0b11111,0b10000,0b10000,0b10000,0b10000,0b10000,0b10000,0b11110};
byte T_STEM[8]    = {0b10000,0b10000,0b10000,0b10000,0b10000,0b10000,0b10000,0b10000};  // plain stem: bottom of P and E
byte T_S_BOT[8]   = {0b00001,0b00001,0b00001,0b00001,0b00001,0b00001,0b00001,0b11110};
// Your star (same one top-left and bottom-right)
byte T_STAR[8]    = {0b00100,0b00100,0b01110,0b11111,0b01110,0b00100,0b00100,0b00000};

void loadTitleChars() {
  lcd.createChar(0, T_PR_TOP);
  lcd.createChar(1, T_U_TOP);
  lcd.createChar(2, T_U_BOT);
  lcd.createChar(3, T_R_BOT);
  lcd.createChar(4, T_SE_TOP);
  lcd.createChar(5, T_STEM);
  lcd.createChar(6, T_S_BOT);
  lcd.createChar(7, T_STAR);
}

// PURSE once, tall across both lines (letters in columns 3,5,7,9,11),
// star in the top-left corner and the bottom-right corner
void drawTitle(bool on) {
  const uint8_t topRow[5] = {0, 1, 0, 4, 4};   // P U R S E (top halves)
  const uint8_t botRow[5] = {5, 2, 3, 6, 5};   // P U R S E (bottom halves; P and E use the plain stem)
  for (int row = 0; row < 2; row++) {
    lcd.setCursor(0, row);
    lcd.print("                ");              // clear the line
    if (!on) continue;
    for (int i = 0; i < 5; i++) {
      lcd.setCursor(3 + 2 * i, row);
      lcd.write((uint8_t)(row == 0 ? topRow[i] : botRow[i]));
    }
  }
  if (on) {
    lcd.setCursor(0, 0);  lcd.write((uint8_t)7);
    lcd.setCursor(15, 1); lcd.write((uint8_t)7);
    lcd.setCursor(11, 1);                      // under the E: cursor underline = its bottom bar
    lcd.cursor();
  } else {
    lcd.noCursor();
  }
}

// ---------- Startup messages ----------
// Print two lines, padded to the full 16 characters so old text is wiped
void showMsg(const char* top, const char* bottom) {
  char line[17];
  snprintf(line, sizeof(line), "%-16s", top);
  lcd.setCursor(0, 0); lcd.print(line);
  snprintf(line, sizeof(line), "%-16s", bottom);
  lcd.setCursor(0, 1); lcd.print(line);
}

// Bottom line with dots that fill in: "starting up." -> ".." -> "..."
void dotsMsg(const char* top, const char* bottom, int rounds) {
  char line[17];
  for (int i = 0; i < rounds * 4; i++) {
    int dots = i % 4;
    snprintf(line, sizeof(line), "%s%.*s", bottom, dots, "...");
    showMsg(top, line);
    delay(350);
  }
}

// ---------- Setup and loop ----------
void setup() {
  lcd.begin(16, 2);

  // 1. the tall PURSE logo
  loadTitleChars();
  drawTitle(true);
  delay(1800);
  lcd.noCursor();
  lcd.clear();

  // 2. starting up, with dots
  dotsMsg("PURSE is", "starting up", 2);

  // 3. the long wait: Bridge.begin() waits for the Linux side + Python logger.
  //    The screen can't change during this wait, so the dots stay full.
  showMsg("PURSE is", "starting up...");
  Bridge.begin();
  Monitor.begin();                     // App Lab console
  Monitor.println("PURSE is starting up");

  showMsg("PURSE is ready!", "~*~*~*~*~*~*~*~*");
  delay(1500);

  const int calCount = CALIBRATE_MS / CAL_READ_EVERY_MS;   // 5 readings
  float gCal = 0;
  while (true) {                       // repeat until skin is actually on the pads
    // 3-second countdown so your skin can settle on the pads
    for (int s = 3; s >= 1; s--) {
      char line[17];
      snprintf(line, sizeof(line), "Starting in %d", s);
      showMsg("Fingers on pads", line);
      delay(1000);
    }

    // 15 seconds of calibration: one reading every 3 seconds, countdown on screen
    Monitor.println("Calibrating...");
    float sum = 0;
    int lastSecs = -1;
    unsigned long calStart = millis();

    for (int i = 1; i <= calCount; i++) {
      unsigned long readTime = calStart + i * CAL_READ_EVERY_MS;
      while ((long)(millis() - readTime) < 0) {           // wait, updating countdown
        int secsLeft = (CALIBRATE_MS - (millis() - calStart) + 999) / 1000;
        if (secsLeft != lastSecs) {
          lastSecs = secsLeft;
          lcd.setCursor(0, 1);
          lcd.print("Calibrating ");
          lcd.print(secsLeft);
          lcd.print("s  ");
        }
        delay(20);
      }
      float r = readGSR();
      sum += r;
      Monitor.print("  Calibration reading ");
      Monitor.print(i);
      Monitor.print(": ");
      Monitor.println(String(r, 1));
    }
    calBaseline = sum / calCount;
    gCal = toConductance(calBaseline);
    if (gCal > 0.5) break;             // skin detected

    Monitor.println("No skin detected - fingers off the pads? Trying again.");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("No skin felt :( ");
    lcd.setCursor(0, 1);
    lcd.print("Try again...    ");
    delay(2500);
  }
  baseline = calBaseline;              // moving baseline starts here

  // choose the animal once, from your resting sweat score
  int chosen = pickAnimal(gCal);
  Monitor.print("Baseline raw: ");    Monitor.print(String(calBaseline, 1));
  Monitor.print("  sweat score: ");   Monitor.print(String(gCal, 1));
  Monitor.print(" uS  GSR_CAL: ");    Monitor.println(String(GSR_CAL, 0));
  Monitor.print("Animal: ");
  Monitor.println(chosen == TURTLE ? "turtle" : chosen == GERBIL ? "gerbil" : "bunny");

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Sweat: ");
  lcd.print(gCal, 1);
  lcd.print(" uS  ");
  lcd.setCursor(0, 1);
  if (chosen == TURTLE)      lcd.print("You're a turtle!");
  else if (chosen == GERBIL) lcd.print("You're a gerbil!");
  else                       lcd.print("You're a bunny!");
  delay(3000);

  startAnimal(chosen);
  phaseStart = millis();
  lastReadAt = millis();
  animalStartMs = millis();            // logger's time zero
}

void loop() {
  static unsigned long lastTick = 0;
  static int lastOn = -1;
  unsigned long now = millis();

  // one reading per second, mood = last 3 vs moving baseline
  checkMood(now);

  // switch between animal and title
  if (!showTitle && now - phaseStart >= ANIMAL_MS) {
    showTitle = true;
    phaseStart = now;
    lastOn = -1;
    lcd.clear();
    loadTitleChars();                   // swap in the tall PURSE letters
    currentPose = nullptr;
  } else if (showTitle && now - phaseStart >= TITLE_MS) {
    showTitle = false;
    phaseStart = now;
    startAnimal(animal);                // same animal, fresh start
  }

  if (showTitle) {
    // 1 second on, half a second off, repeating
    int on = ((now - phaseStart) % (TITLE_ON_MS + TITLE_OFF_MS)) < TITLE_ON_MS ? 1 : 0;
    if (on != lastOn) {
      lastOn = on;
      drawTitle(on == 1);
    }
  } else if (now - lastTick >= (unsigned long)tickMs()) {
    lastTick = now;
    if (animal == BUNNY)       bunnyTick();
    else if (animal == TURTLE) turtleTick();
    else                       gerbilTick();
  }
}

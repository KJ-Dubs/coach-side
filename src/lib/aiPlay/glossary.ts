/**
 * CoachSide basketball glossary: one versioned registry of formations,
 * actions, reads, defenses, situations and floor landmarks, written in
 * CoachSide's own words. AI Playmaker retrieves only the entries a coach's
 * wording matches (never the whole list), and the same entries drive the
 * browsable glossary and the saved play's index. Pure and browser-safe.
 */
import type { LandmarkId } from "./landmarks";

export const GLOSSARY_VERSION = 2;

export type TermCategory =
  | "formation"
  | "action"
  | "screen"
  | "cut"
  | "pass"
  | "read"
  | "defense"
  | "situation"
  | "landmark"
  | "shot";

export const TERM_CATEGORY_LABEL: Record<TermCategory, string> = {
  formation: "Formations & spacing",
  action: "Actions",
  screen: "Screens",
  cut: "Cuts",
  pass: "Passing & ball movement",
  read: "Reads & concepts",
  defense: "Defenses",
  situation: "Situations",
  landmark: "Floor spots",
  shot: "Shots",
};

export type GlossaryTerm = {
  id: string;
  name: string;
  category: TermCategory;
  /** Other ways coaches say it (matched after normalizing case, hyphens and number words). */
  aliases: string[];
  /** What it is, in one or two sentences. */
  definition: string;
  /** Spacing, lane and role requirements. */
  needs?: string;
  /** How it usually runs, in the order it happens. */
  how?: string;
  /** Common counters or next reads. */
  counters?: string;
  /** Starting alignment for formations (player number to landmark). */
  start?: Partial<Record<"1" | "2" | "3" | "4" | "5", LandmarkId>>;
  /** Landmarks this term is about. */
  spots?: LandmarkId[];
  /** Entries worth reading alongside this one. */
  related?: string[];
  /** How it files into the existing play index. */
  index?: {
    category?: "Offense" | "BLOB" | "SLOB" | "Defense" | "Press Break" | "Presses";
    concepts?: string[];
    defenses?: string[];
    outcomes?: string[];
    primary_actions?: string[];
    time_pressure?: string;
  };
  /** A prompt a coach could type in AI Playmaker. */
  example?: string;
};

const T = (t: GlossaryTerm) => t;

export const GLOSSARY: readonly GlossaryTerm[] = [
  /* ---------------- formations & spacing ---------------- */
  T({
    id: "five_out", name: "5-Out", category: "formation",
    aliases: ["5 out", "5 out offense", "5 out spacing", "open post", "5 out motion", "all 5 on the perimeter"],
    definition: "Starting spacing with all five players behind the three-point line and nobody in the post, so the lane is empty for drives and cuts.",
    needs: "One player at the top, two on the wings, two in the corners. No one starts at an elbow, block or in the lane.",
    how: "Pass, cut and fill; any screen or post-up starts with a player leaving the perimeter and the others keeping their spacing.",
    counters: "If help sinks into the lane, kick to the open corner or wing.",
    start: { "1": "top", "2": "right_wing", "3": "left_wing", "4": "right_corner", "5": "left_corner" },
    related: ["corner_3", "drive_and_kick", "basket_cut"],
    index: { concepts: ["5 Out"] },
    example: "5-out set where the top passes to the wing, basket cuts, and the corner fills for a wing three",
  }),
  T({
    id: "four_out_1_in", name: "4-Out 1-In", category: "formation",
    aliases: ["4 out 1 in", "4 out", "4 around 1"],
    definition: "Four perimeter players around one post player.",
    needs: "Two guards in the slots, two wings or corners, one player on a block, in the high post or in the dunker spot.",
    how: "The post screens, seals or flashes while the four perimeter players pass, cut and replace.",
    start: { "1": "left_slot", "2": "right_slot", "3": "left_corner", "4": "right_corner", "5": "right_block" },
    related: ["low_post", "high_post", "post_entry"],
    index: { concepts: ["4 Out 1 In"] },
    example: "4-out 1-in post entry from the wing with a weak-side flare for a three",
  }),
  T({
    id: "three_out_2_in", name: "3-Out 2-In", category: "formation",
    aliases: ["3 out 2 in", "3 out", "3 2 offense", "2 bigs"],
    definition: "Three perimeter players with two post players inside.",
    needs: "A point at the top, two wings, and two posts on the blocks or one block and one elbow.",
    how: "Posts cross-screen or play high-low while the perimeter reverses the ball.",
    start: { "1": "top", "2": "right_wing", "3": "left_wing", "4": "left_block", "5": "right_block" },
    related: ["high_low", "cross_screen"],
    index: { concepts: ["Post"] },
    example: "3-out 2-in cross screen for a post touch on the right block",
  }),
  T({
    id: "horns", name: "Horns", category: "formation",
    aliases: ["horns", "horns set", "horns alignment", "2 high elbows", "2 high", "v set"],
    definition: "Alignment with the ball at the top, two players at the elbows and two players in the corners.",
    needs: "Point guard with the ball at the top, both elbows filled (usually the bigs), both corners filled by shooters.",
    how: "The ball handler picks an elbow: a ball screen from one elbow, or a pass to an elbow followed by a handoff, flare or cut.",
    counters: "Elbow player pops or rolls; the far elbow screens away; corners lift or stay for the kick-out.",
    start: { "1": "top", "2": "right_corner", "3": "left_corner", "4": "left_elbow", "5": "right_elbow" },
    spots: ["left_elbow", "right_elbow", "left_corner", "right_corner", "top"],
    related: ["horns_action", "elbow", "pick_and_roll"],
    index: { concepts: ["Set"] },
    example: "Horns set with a ball screen from the right elbow and a roll to the rim",
  }),
  T({
    id: "horns_action", name: "Horns action / Horns entry", category: "action",
    aliases: ["horns action", "horns entry", "out of horns", "into horns", "utilizing horns", "using horns", "use horns", "horns look", "horns series", "horns ball screen", "lift to horns"],
    definition: "The actions run from two players at the elbows with the ball at the top: an elbow ball screen with a roll or pop, or an elbow entry pass followed by a handoff or screen away.",
    needs: "Both elbows must be filled at the moment of the action and both corners should stay spaced. If the play starts in another alignment such as 5-out, two players (usually the wings or the bigs) first lift or cut to the elbows while the corners stay put.",
    how: "1) Fill both elbows. 2) One elbow player screens for the ball handler, who dribbles off it toward that side. 3) The screener rolls to the rim or pops; the other elbow player spaces or screens away. 4) Help comes from the corner defender, so the ball is kicked to that corner for a three, or dropped to the roller.",
    counters: "Reject the screen and drive the other way; elbow entry and dribble handoff; far-elbow flare screen for the weak-side shooter.",
    spots: ["left_elbow", "right_elbow"],
    related: ["horns", "five_out", "pick_and_roll", "pick_and_pop", "drive_and_kick", "corner_3"],
    index: { concepts: ["Set"], primary_actions: ["Ball screen"] },
    example: "I want a 5 out offense set that executes a corner 3 point shot by utilizing horns action",
  }),
  T({
    id: "box", name: "Box", category: "formation",
    aliases: ["box", "box set", "box formation", "box alignment"],
    definition: "Four players form a square: two at the elbows and two on the blocks, with the fifth player handling or inbounding the ball.",
    needs: "Both elbows and both blocks filled; the ball is at the top or with the inbounder.",
    how: "Players screen across, up or down for each other; common for inbound plays and quick hitters.",
    start: { "1": "top", "2": "left_block", "3": "right_block", "4": "left_elbow", "5": "right_elbow" },
    related: ["blob", "cross_screen", "back_screen"],
    index: { concepts: ["Set"] },
    example: "Box set with a cross screen on the blocks and a down screen for a shooter to the wing",
  }),
  T({
    id: "stack", name: "Stack", category: "formation",
    aliases: ["stack", "stack set", "double stack", "stacks"],
    definition: "Players line up tight together in one or two lines (stacks) along the lane and break out in different directions.",
    needs: "A stack on a lane line (block and elbow), or one on each side for a double stack.",
    how: "The bottom player pops out off the top player's screen; the screener then seals or slips to the rim.",
    start: { "1": "top", "2": "left_block", "3": "right_block", "4": "left_elbow", "5": "right_elbow" },
    related: ["down_screen", "blob"],
    index: { concepts: ["Set"] },
    example: "Double stack where both shooters pop to the wings off down screens",
  }),
  T({
    id: "diamond", name: "Diamond", category: "formation",
    aliases: ["diamond", "diamond set", "diamond formation", "1 2 1 set"],
    definition: "Four players in a diamond: one at the high post, one on each side of the lane and one near the rim.",
    needs: "High post, both lane sides (blocks or short corners) and the rim or mid-lane filled, with the ball at the top or out of bounds.",
    how: "The high player screens down for the low player; the side players pop to the corners or wings.",
    start: { "1": "top", "2": "left_block", "3": "right_block", "4": "high_post", "5": "rim" },
    related: ["blob", "back_screen"],
    index: { concepts: ["Set"] },
    example: "Diamond baseline inbound play with a back screen for a layup",
  }),
  T({
    id: "one_four_high", name: "1-4 High", category: "formation",
    aliases: ["1 4 high", "14 high", "1 4 set"],
    definition: "The point guard at the top with four players across the free-throw line extended: both elbows and both wings.",
    needs: "Elbows and wings filled, so the whole baseline is empty for backdoor cuts.",
    how: "Enter to an elbow or wing, then cut backdoor, screen away or run a handoff.",
    start: { "1": "top", "2": "right_wing", "3": "left_wing", "4": "left_elbow", "5": "right_elbow" },
    related: ["backdoor", "ucla"],
    index: { concepts: ["3 High"] },
    example: "1-4 high entry to the elbow with a backdoor cut from the wing",
  }),
  T({
    id: "one_four_low", name: "1-4 Low", category: "formation",
    aliases: ["1 4 low", "14 low", "flat", "1 4 flat"],
    definition: "The ball handler alone at the top with four players flat along the baseline: both corners and both blocks or dunker spots.",
    needs: "Corners and both low spots filled so the ball handler has the whole top of the floor to attack one-on-one.",
    how: "Isolation drive from the top; help from a corner or block leaves that player open.",
    start: { "1": "top", "2": "right_corner", "3": "left_corner", "4": "left_block", "5": "right_block" },
    related: ["drive_and_kick", "last_shot"],
    index: { concepts: ["Set"] },
    example: "1-4 low isolation for the point guard with a kick to the corner",
  }),
  /* ---------------- named actions & sets ---------------- */
  T({
    id: "motion", name: "Motion offense", category: "action",
    aliases: ["motion", "motion offense", "pass and cut", "pass cut fill", "read and react", "continuity"],
    definition: "Rule-based offense built on passing, cutting and screening instead of one scripted shot.",
    needs: "Balanced spacing and every player filling the open spot after a cut.",
    how: "Pass, then basket cut or screen away; teammates fill toward the ball.",
    related: ["five_out", "basket_cut", "give_and_go"],
    index: { concepts: ["Motion"] },
    example: "5-out motion: pass to the wing, basket cut, fill, and swing for a shot",
  }),
  T({
    id: "pick_and_roll", name: "Pick and roll", category: "action",
    aliases: ["pick and roll", "pnr", "p and r", "pick n roll", "ball screen", "on ball screen", "screen and roll", "high ball screen", "side pick and roll", "middle pick and roll"],
    definition: "A teammate screens the ball handler's defender, the ball handler DRIBBLES off the screen, and the screener rolls to the rim. If the handler only passes, it is a slip or a ghost, not a pick and roll.",
    needs: "The screener sets up beside the on-ball defender, on the side the handler will attack; the other three players space behind the arc, with the corners filled.",
    how: "1) Screen on the on-ball defender's hip. 2) Dribble shoulder to shoulder past the screen. 3) Screener rolls to the rim. 4) Read: pass to the roller, shoot, or kick to the shooter whose defender helped.",
    counters: "Pick and pop, slip, reject the screen, short roll.",
    related: ["pick_and_pop", "slip", "reject", "short_roll", "drive_and_kick", "on_ball_screen"],
    index: { primary_actions: ["Ball screen"] },
    example: "High pick and roll with the roller finishing at the rim",
  }),
  T({
    id: "pick_and_pop", name: "Pick and pop", category: "action",
    aliases: ["pick and pop", "pnp", "pick n pop", "screen and pop", "pop"],
    definition: "Ball screen where the screener steps out behind the arc for a jump shot instead of rolling to the rim.",
    needs: "A screener who can shoot, and an open spot at the top, slot or wing to pop into.",
    how: "Screen on the ball, ball handler drives off it, screener pops to the perimeter and receives the pass for a shot.",
    related: ["pick_and_roll", "top_3", "wing_3"],
    index: { primary_actions: ["Ball screen"], outcomes: ["3-point look"] },
    example: "Side pick and pop for a top-of-the-key three",
  }),
  T({
    id: "dho", name: "Dribble handoff (DHO)", category: "action",
    aliases: ["dribble handoff", "dho", "hand off", "handoff", "dribble hand off", "get action"],
    definition: "The ball handler dribbles at a teammate and hands the ball off while acting as a screener.",
    needs: "The receiver comes to the ball; the handler stays between the receiver's defender and the ball.",
    how: "1) Dribble toward the receiver. 2) Receiver cuts tight off the handler and takes the handoff. 3) Receiver turns the corner to drive or shoot; the handler rolls or pops.",
    counters: "Backdoor if the defender jumps the handoff; keep the ball and drive if the defender trails.",
    related: ["backdoor", "pick_and_roll"],
    index: { primary_actions: ["Off-ball screen"] },
    example: "Dribble handoff from the slot to the wing, then a drive and kick to the corner",
  }),
  T({
    id: "spain_pnr", name: "Spain pick and roll", category: "action",
    aliases: ["spain pick and roll", "spain pnr", "spain", "spain action", "stack pick and roll", "spanish pick and roll"],
    definition: "Two screens working together: a ball screen (or a ball screen the screener slips), plus a third player's back screen on that screener's own defender so he dives to the rim unguarded. The back-screener then pops out for a three.",
    counters: "Throw back to the back-screener popping to the top; slip the ball screen if the defense switches early.",
    needs: "A ball handler wherever the coach wants it run (top or a wing), a screener, a back-screener starting low (block, lane or dunker spot), and two spaced shooters. It is never just any two screens.",
    how: "Classic: 1) Ball screen and, in the same step, the back-screener sets on the basket side of the roller's defender. 2) Handler dribbles off the ball screen, roller dives behind the back screen, back-screener pops. Slip version: the screener only shows the ball screen and dives early behind the back screen; the handler can stay and pass to him.",
    related: ["pick_and_roll", "back_screen", "slip", "on_ball_screen"],
    index: { primary_actions: ["Ball screen", "Off-ball screen"] },
    example: "Spain action on the left wing with the 5 slipping for a layup",
  }),
  T({
    id: "zipper", name: "Zipper", category: "action",
    aliases: ["zipper", "zipper cut", "zip", "zipper entry"],
    definition: "A player cuts straight up the lane line from the block to the slot or top off a down screen to receive the ball.",
    needs: "A cutter on the block and a screener at the elbow on the same side.",
    how: "Screener screens down, cutter zips up to the slot for the entry pass, then the offense flows into a ball screen or handoff.",
    related: ["down_screen", "pick_and_roll"],
    index: { primary_actions: ["Down screen"] },
    example: "Zipper cut to the slot followed by a side ball screen",
  }),
  T({
    id: "ucla", name: "UCLA cut", category: "cut",
    aliases: ["ucla", "ucla cut", "ucla screen", "ucla action"],
    definition: "The guard passes to the wing and cuts to the block off a back screen from the high post.",
    needs: "A screener at the elbow and an open block on the ball side.",
    how: "Pass to the wing, cut off the elbow back screen to the rim, look for the layup; the screener then pops for the ball.",
    related: ["back_screen", "one_four_high"],
    index: { primary_actions: ["Off-ball screen", "Cut"], outcomes: ["Rim finish"] },
    example: "UCLA cut from the top for a layup, with the screener popping out",
  }),
  T({
    id: "floppy", name: "Floppy", category: "action",
    aliases: ["floppy", "floppy action", "single double"],
    definition: "A shooter starts under the rim and chooses to come off a single screen on one side or screens on the other side.",
    needs: "Shooter under the rim, screeners on both blocks or lane lines, ball at the top.",
    how: "Shooter reads the defender and curls or pops to a wing off one of the screens for a catch and shoot.",
    related: ["down_screen", "stagger", "wing_3"],
    index: { primary_actions: ["Down screen"], outcomes: ["3-point look"] },
    example: "Floppy for a shooter coming off a down screen to the right wing",
  }),
  T({
    id: "flex", name: "Flex", category: "action",
    aliases: ["flex", "flex offense", "flex cut", "flex action", "flex screen"],
    definition: "A baseline back screen for a cutter going across the lane, followed by a down screen for the screener (screen the screener).",
    needs: "A cutter in the corner, a screener on the ball-side block and guards at both slots.",
    how: "1) Guard-to-guard pass. 2) Corner cuts off the block screen to the rim. 3) The passer screens down for the block screener, who pops to the elbow or slot.",
    related: ["cross_screen", "down_screen", "screen_the_screener"],
    index: { concepts: ["Motion"], primary_actions: ["Off-ball screen"] },
    example: "Flex cut for a layup with a down screen for the screener",
  }),
  T({
    id: "iverson", name: "Iverson cut", category: "cut",
    aliases: ["iverson", "iverson cut", "iverson action", "ai cut", "over the top"],
    definition: "A wing cuts across the top of the floor over two screens at the elbows to catch on the opposite wing.",
    needs: "Screeners at both elbows, the cutter starting on one wing, the ball at the top.",
    how: "Cutter runs over both elbow screens to the far wing, catches, and attacks or plays a two-man game.",
    related: ["horns", "stagger"],
    index: { primary_actions: ["Off-ball screen", "Cut"] },
    example: "Iverson cut to the right wing into a wing ball screen",
  }),
  T({
    id: "give_and_go", name: "Give and go", category: "action",
    aliases: ["give and go", "give n go", "pass and cut to the rim", "give go"],
    definition: "A player passes to a teammate and immediately cuts to the rim to get the ball back.",
    needs: "An empty lane and a passer who can hit the cutter.",
    how: "Pass, basket cut in front of the defender, return pass for a layup.",
    related: ["basket_cut", "five_out"],
    index: { primary_actions: ["Cut"], outcomes: ["Rim finish"] },
    example: "5-out give and go from the top through the wing",
  }),
  T({
    id: "drive_and_kick", name: "Drive and kick", category: "action",
    aliases: ["drive and kick", "drive kick", "penetrate and kick", "kick out", "kickout", "penetrate and pitch", "drive and dish"],
    definition: "The ball handler drives into the lane to draw a help defender, then passes out to the shooter that defender left.",
    needs: "Shooters spaced behind the arc, especially in the corners.",
    how: "Dribble into the paint, read the helper, pass to the open corner or wing for a catch and shoot.",
    related: ["corner_3", "relocation"],
    index: { primary_actions: ["Dribble drive"], outcomes: ["3-point look"] },
    example: "Drive from the wing and kick to the weak-side corner for three",
  }),
  T({
    id: "high_low", name: "High-low", category: "action",
    aliases: ["high low", "hi lo", "high low action", "big to big"],
    definition: "One post player at the high post passes to the other post player sealing at the rim.",
    needs: "One player at the elbow or high post and one sealing on the block.",
    how: "Enter the ball to the high post, low post seals, high post passes inside.",
    related: ["high_post", "low_post"],
    index: { concepts: ["High-Low"], primary_actions: ["High-low"], outcomes: ["Post touch"] },
    example: "High-low from the elbow to the block against a 2-3 zone",
  }),
  T({
    id: "post_entry", name: "Post entry", category: "pass",
    aliases: ["post entry", "post up", "feed the post", "post touch", "dump it inside", "enter the post"],
    definition: "A pass from the wing or corner to a player posting on the block.",
    needs: "A passer on the wing or in the corner and a post player sealing on the ball-side block.",
    how: "Enter from the wing, then the passer cuts or relocates (Laker cut or split).",
    related: ["low_post", "split_post"],
    index: { concepts: ["Post"], primary_actions: ["Post entry"], outcomes: ["Post touch"] },
    example: "Post entry from the right wing with the passer relocating to the corner",
  }),
  T({
    id: "split_post", name: "Split the post", category: "action",
    aliases: ["split post", "split the post", "split action", "splits", "post split"],
    definition: "After a pass to the post, the two nearest perimeter players screen for each other.",
    needs: "The ball in the high or low post and two perimeter players on that side.",
    how: "Pass to the post, the passer screens for the next player, who curls or pops; the screener slips.",
    related: ["post_entry", "slip"],
    index: { concepts: ["Split Post"], primary_actions: ["Split post"] },
    example: "Elbow entry and split cut for a shooter curling to the wing",
  }),
  T({
    id: "screen_the_screener", name: "Screen the screener", category: "screen",
    aliases: ["screen the screener", "sts", "screen for the screener"],
    definition: "A player who has just set a screen immediately receives a screen from a third player.",
    needs: "Three players working in order: first screener, cutter, second screener.",
    how: "First screen frees the cutter, second screen frees the first screener for a shot.",
    related: ["flex", "stagger"],
    index: { primary_actions: ["Off-ball screen"] },
    example: "Cross screen then a down screen for the screener to shoot at the elbow",
  }),
  /* ---------------- screens ---------------- */
  T({
    id: "on_ball_screen", name: "On-ball screen", category: "screen",
    aliases: ["on the ball screen", "screen on the ball", "ball screen action", "step up screen"],
    definition: "A screen on the defender guarding the ball. It only counts when the ball handler dribbles past it, shoulder to shoulder with the screener.",
    needs: "The screener stands still beside the on-ball defender's hip, on the side the handler will attack. Which hip depends on the route, not on where the screener came from.",
    how: "Set the screen, wait until it is still, dribble off it; the screener then rolls, pops or short rolls.",
    counters: "Reject it (drive the other way), slip it, or ghost it.",
    related: ["pick_and_roll", "pick_and_pop", "reject", "slip", "ghost", "screening_angle"],
    index: { primary_actions: ["Ball screen"] },
    example: "Step-up screen on the right wing, drive baseline",
  }),
  T({
    id: "off_ball_screen", name: "Off-ball screen", category: "screen",
    aliases: ["off ball screen", "off the ball screen", "away screen", "screen away", "screen away from the ball"],
    definition: "A screen on the defender of a teammate who does not have the ball, so that teammate gets open cutting off it. Down, flare, back and cross screens are all off-ball screens.",
    needs: "The screener stands in the path the defender must run to follow the cutter, and the cutter leaves right after the screen is set, passing close to the screener.",
    how: "Screener sets on the defender, cutter sets up and runs shoulder to shoulder past the screen, passer delivers on time.",
    counters: "Curl, fade or back cut depending on how the defender plays it; the screener slips if they switch.",
    related: ["down_screen", "flare", "back_screen", "cross_screen", "stagger", "screening_angle"],
    index: { primary_actions: ["Off-ball screen"] },
    example: "Screen away for the weak-side wing to catch at the top",
  }),
  T({
    id: "reject", name: "Reject the screen", category: "screen",
    aliases: ["reject", "reject the screen", "refuse the screen", "refuse", "reject the ball screen", "deny the screen"],
    definition: "The ball handler sees the defender cheating toward the ball screen and dribbles the opposite way, away from the screen.",
    needs: "A ball screen set on one side and an open driving lane on the other.",
    how: "Screen arrives, defender jumps to that side, handler drives the other way to the rim or the baseline.",
    related: ["pick_and_roll", "on_ball_screen"],
    index: { primary_actions: ["Ball screen", "Dribble drive"] },
    example: "Reject the side ball screen and drive baseline for a layup",
  }),
  T({
    id: "screening_angle", name: "Screening angle / legal screen", category: "screen",
    aliases: ["screening angle", "screen angle", "angle of the screen", "legal screen", "set a screen", "moving screen", "illegal screen", "set a good screen"],
    definition: "A screen is a still body placed next to a defender, in the path that defender needs. The angle is chosen from where the teammate wants to go. It is not a shove or a hold, and the screener may not be moving at contact.",
    needs: "Feet set before the teammate arrives, about an arm's length from the defender, never on top of him. Back screens stand between the defender and the basket; ball screens stand on the hip the dribbler attacks.",
    how: "Sprint to the spot, come to a stop facing the defender, hold until the teammate has gone past, then roll, pop or slip.",
    related: ["on_ball_screen", "off_ball_screen", "back_screen"],
    example: "Back screen for the wing with the screener set on the defender's basket side",
  }),
  T({
    id: "down_screen", name: "Down screen / Pin down", category: "screen",
    aliases: ["down screen", "pin down", "pindown", "pin", "screen down"],
    definition: "An off-ball screen set toward the baseline on the defender of a teammate who then cuts up toward the ball. The screener stands in the path the defender must run to follow.",
    needs: "A screener higher than the cutter (elbow or wing) and a cutter on the block or in the corner.",
    how: "Screener moves down, cutter comes up off the screen to the wing or slot for a catch.",
    counters: "Curl if the defender trails, fade if the defender goes under, slip if they switch.",
    related: ["curl", "floppy", "zipper", "off_ball_screen"],
    index: { primary_actions: ["Down screen"] },
    example: "Pin down for the corner shooter to catch on the wing",
  }),
  T({
    id: "flare", name: "Flare screen", category: "screen",
    aliases: ["flare", "flare screen", "fade screen", "flare action"],
    definition: "An off-ball screen set on a shooter's defender, on the side away from the ball, so the shooter fades away from the ball for a skip or swing pass and the defender is caught behind the screen.",
    needs: "A shooter at the top or slot, a screener behind them, and an open wing or corner to fade into.",
    how: "Screener sets the flare, shooter fades to the wing or corner, the ball is skipped over the top.",
    related: ["skip_pass", "wing_3", "off_ball_screen"],
    index: { primary_actions: ["Flare screen"], outcomes: ["3-point look"] },
    example: "Flare screen for the slot shooter fading to the left wing",
  }),
  T({
    id: "back_screen", name: "Back screen", category: "screen",
    aliases: ["back screen", "backscreen", "back pick", "rip screen", "up screen", "blind screen"],
    definition: "An off-ball screen set on the basket side of a defender, behind his back, so the teammate he guards can cut to the rim. Also used on the roller's defender in Spain.",
    needs: "A screener coming up from the block or lane to the defender's basket side, an open lane, and a cutter who goes to the rim right after it is set.",
    how: "Screener steps up behind the defender, cutter goes to the rim for a lob or layup, screener pops out.",
    related: ["ucla", "spain_pnr", "screening_angle"],
    index: { primary_actions: ["Off-ball screen"], outcomes: ["Rim finish"] },
    example: "Back screen for the wing cutting to the rim",
  }),
  T({
    id: "cross_screen", name: "Cross screen", category: "screen",
    aliases: ["cross screen", "block to block screen", "lane screen", "cross pick"],
    definition: "An off-ball screen set across the lane, usually block to block, on the defender of a post player who then cuts to the ball side.",
    needs: "Players on both blocks and the ball on a wing.",
    how: "Weak-side or ball-side post screens across, the other post cuts over or under the screen to the ball-side block.",
    related: ["flex", "post_entry", "off_ball_screen"],
    index: { primary_actions: ["Off-ball screen"], outcomes: ["Post touch"] },
    example: "Cross screen for a post-up on the right block",
  }),
  T({
    id: "stagger", name: "Stagger screen", category: "screen",
    aliases: ["stagger", "staggered screen", "stagger screen", "staggered screens", "double stagger", "staggers", "double away"],
    definition: "Two screeners set screens one after the other for the same cutter.",
    needs: "Two screeners lined up in the cutter's path with a few feet between them.",
    how: "Cutter runs off the first screen, then the second, and catches on the wing or at the top for a shot.",
    counters: "Curl the second screen; second screener slips; first screener pops.",
    related: ["wing_3", "elevator"],
    index: { primary_actions: ["Stagger"], outcomes: ["3-point look"] },
    example: "Stagger screens for a shooter coming from the corner to the wing for three",
  }),
  T({
    id: "elevator", name: "Elevator screen", category: "screen",
    aliases: ["elevator", "elevator screen", "elevator doors", "gate", "gate screen"],
    definition: "Two screeners stand side by side and close together after the shooter runs between them.",
    needs: "Two screeners at the elbows or along the lane and a shooter starting under the rim.",
    how: "Shooter sprints up between the screeners to the top; the screeners close the gap on the defender.",
    related: ["top_3", "stagger"],
    index: { primary_actions: ["Off-ball screen"], outcomes: ["3-point look"] },
    example: "Elevator screen for a three at the top of the key",
  }),
  T({
    id: "ghost", name: "Ghost screen", category: "screen",
    aliases: ["ghost", "ghost screen", "ghost the screen", "fake screen"],
    definition: "The screener runs at the ball handler's defender as if to set a ball screen, never makes contact, and sprints out behind the arc. The ball handler does not have to dribble off anything.",
    needs: "An open wing or slot for the ghost screener to run to.",
    how: "Screener approaches, flares out behind the arc as the ball handler attacks the confused defenders.",
    related: ["pick_and_pop", "slip", "on_ball_screen"],
    index: { primary_actions: ["Slip"] },
    example: "Ghost screen into a wing three",
  }),
  T({
    id: "slip", name: "Slip", category: "screen",
    aliases: ["slip", "slip the screen", "slip screen", "early roll"],
    definition: "The screener shows a screen, then cuts to the rim before making contact. It punishes a defender who jumps out early. The ball handler can stay put and pass: a slip is not a used ball screen.",
    needs: "A defender who is jumping out early to hedge or switch.",
    how: "Run at the defender as if to screen, plant a step short, then dive to the rim for the pass. A teammate's back screen on the slipper's defender turns it into Spain action.",
    related: ["pick_and_roll", "ghost", "spain_pnr"],
    index: { concepts: ["Slips"], primary_actions: ["Slip"], outcomes: ["Rim finish"] },
    example: "Slip the ball screen for a layup",
  }),
  T({
    id: "short_roll", name: "Short roll", category: "action",
    aliases: ["short roll", "pocket pass", "roll to the nail", "4 on 3"],
    definition: "The screener rolls only to the free-throw line area to catch against a trap or hedge and make the next pass.",
    needs: "Two defenders on the ball and shooters spaced in both corners.",
    how: "Screen, roll to the middle of the lane, catch, then pass to the corner or finish.",
    related: ["pick_and_roll", "corner_3"],
    index: { primary_actions: ["Ball screen"] },
    example: "Short roll catch at the nail and a kick to the corner",
  }),
  /* ---------------- cuts ---------------- */
  T({
    id: "backdoor", name: "Backdoor cut", category: "cut",
    aliases: ["backdoor", "back door", "backdoor cut", "back cut"],
    definition: "A cut behind an overplaying defender straight to the rim.",
    needs: "An empty lane behind the cutter and a passer at the top, elbow or wing.",
    how: "Step toward the ball, then cut hard behind the defender to the rim for a bounce pass.",
    related: ["one_four_high", "dho"],
    index: { concepts: ["Backdoor"], primary_actions: ["Backdoor"], outcomes: ["Rim finish"] },
    example: "Backdoor cut from the wing with a pass from the elbow",
  }),
  T({
    id: "basket_cut", name: "Basket cut", category: "cut",
    aliases: ["basket cut", "rim cut", "face cut", "front cut", "cut to the basket", "cut to the rim", "dive"],
    definition: "A direct cut to the rim, usually right after passing.",
    needs: "An empty lane; the cutter clears out to the weak side if the pass does not come.",
    how: "Pass, cut to the rim, then clear to the open corner while teammates fill up.",
    related: ["give_and_go", "motion"],
    index: { primary_actions: ["Cut"] },
    example: "Pass to the wing and basket cut, then fill the weak-side corner",
  }),
  T({
    id: "curl", name: "Curl cut", category: "cut",
    aliases: ["curl", "curl cut", "tight curl"],
    definition: "A cut that wraps tightly around a screen toward the lane.",
    needs: "A defender trailing the cutter over the screen.",
    how: "Come off the screen shoulder to shoulder and turn toward the elbow or rim.",
    related: ["down_screen", "stagger"],
    index: { primary_actions: ["Cut"] },
    example: "Curl off a pin down to the elbow for a jumper",
  }),
  T({
    id: "flash", name: "Flash cut", category: "cut",
    aliases: ["flash", "flash cut", "flash to the high post", "flash middle"],
    definition: "A quick cut from the weak side into an open area near the ball, usually the high post.",
    needs: "An empty high post or middle of the zone.",
    how: "Cut from the weak-side block or wing to the elbow or middle, catch and face up.",
    related: ["high_post", "zone_2_3"],
    index: { primary_actions: ["Flash"] },
    example: "Flash to the high post against a 2-3 zone and pass to the short corner",
  }),
  T({
    id: "relocation", name: "Relocation", category: "cut",
    aliases: ["relocation", "relocate", "relocates", "drift", "lift", "fill", "replace", "shake"],
    definition: "A shooter moves along the three-point line to a new open spot after passing or while a teammate drives.",
    needs: "An open perimeter spot one pass away from the ball.",
    how: "Drift to the corner, lift to the wing, or fill the spot a cutter left.",
    related: ["drive_and_kick", "five_out"],
    index: { primary_actions: ["Cut"] },
    example: "Pass, relocate to the corner, and catch the kick-out for three",
  }),
  /* ---------------- passing & ball movement ---------------- */
  T({
    id: "skip_pass", name: "Skip pass", category: "pass",
    aliases: ["skip", "skip pass", "cross court pass", "skip it"],
    definition: "A pass over the defense from one side of the floor to the other, skipping the player in between.",
    needs: "A shooter spotted up on the weak-side wing or corner.",
    how: "Throw over the help defense to the far wing or corner for a catch and shoot.",
    related: ["flare", "weak_side"],
    index: { primary_actions: ["Skip pass"] },
    example: "Skip pass from the right wing to the left corner for three",
  }),
  T({
    id: "swing", name: "Swing / Ball reversal", category: "pass",
    aliases: ["swing", "swing pass", "ball reversal", "reversal", "reverse the ball", "swing the ball", "reverse it"],
    definition: "Moving the ball from one side of the floor to the other with one or two quick passes through the top.",
    needs: "A player at the top or slot to pass through.",
    how: "Wing to top to opposite wing, making the defense shift side to side.",
    related: ["skip_pass", "weak_side"],
    index: { concepts: ["Swing"], outcomes: ["Reversal / reset"] },
    example: "Swing the ball from the right wing through the top to the left wing for a shot",
  }),
  /* ---------------- reads & concepts ---------------- */
  T({
    id: "strong_side", name: "Strong side / Ball side", category: "read",
    aliases: ["strong side", "ball side", "ballside", "strongside"],
    definition: "The half of the floor, split down the middle of the lane, where the ball is.",
    related: ["weak_side"],
  }),
  T({
    id: "weak_side", name: "Weak side / Help side", category: "read",
    aliases: ["weak side", "weakside", "help side", "helpside", "opposite side", "back side", "backside"],
    definition: "The half of the floor away from the ball, where help defenders stand and where skip passes and flare screens find shooters.",
    related: ["strong_side", "skip_pass"],
  }),
  T({
    id: "primary_read", name: "Primary read", category: "read",
    aliases: ["primary read", "first read", "first option", "first look", "option 1"],
    definition: "The first scoring option the play is designed to create.",
    related: ["secondary_read"],
  }),
  T({
    id: "secondary_read", name: "Secondary read", category: "read",
    aliases: ["secondary read", "second read", "second option", "counter", "next read", "option 2"],
    definition: "The next option when the defense takes away the first one.",
    related: ["primary_read"],
  }),
  /* ---------------- shots ---------------- */
  T({
    id: "corner_3", name: "Corner 3", category: "shot",
    aliases: ["corner 3", "corner 3 point", "corner 3 pointer", "corner 3 point shot", "corner 3pt", "3 from the corner", "3 in the corner", "corner shot", "corner triple"],
    definition: "A three-point shot from the corner, along the sideline near the baseline.",
    needs: "The shooter must be in the corner behind the arc and receive the ball there; the pass usually comes from a drive or the wing.",
    spots: ["left_corner", "right_corner"],
    related: ["drive_and_kick"],
    index: { outcomes: ["3-point look"] },
    example: "Baseline drive and kick for a corner 3",
  }),
  T({
    id: "wing_3", name: "Wing 3", category: "shot",
    aliases: ["wing 3", "wing 3 pointer", "wing 3 point shot", "wing 3 point", "3 on the wing", "3 from the wing", "wing triple"],
    definition: "A three-point shot from the wing, free-throw line extended.",
    spots: ["left_wing", "right_wing"],
    index: { outcomes: ["3-point look"] },
    example: "Stagger screens for a wing 3",
  }),
  T({
    id: "top_3", name: "Top-of-the-key 3", category: "shot",
    aliases: ["top 3", "top of the key 3", "3 at the top", "3 from the top", "top of the key 3 pointer", "straight away 3"],
    definition: "A three-point shot from the top of the key or the slots.",
    spots: ["top", "left_slot", "right_slot"],
    index: { outcomes: ["3-point look"] },
    example: "Elevator screen for a three at the top",
  }),
  T({
    id: "deep_3", name: "Deep 3", category: "shot",
    aliases: ["deep 3", "logo 3", "deep three pointer", "long 3"],
    definition: "A three-point shot from well behind the line, more than about 25 feet from the rim.",
    index: { outcomes: ["3-point look"] },
  }),
  T({
    id: "layup", name: "Layup / Rim finish", category: "shot",
    aliases: ["layup", "lay up", "rim finish", "dunk", "lob", "finish at the rim", "at the rim"],
    definition: "A shot taken right at the rim.",
    spots: ["rim"],
    index: { outcomes: ["Rim finish"] },
    example: "Back screen for a layup",
  }),
  T({
    id: "midrange", name: "Mid-range", category: "shot",
    aliases: ["mid range", "midrange", "elbow jumper", "pull up", "15 footer"],
    definition: "A two-point jump shot outside the paint and inside the three-point line.",
    index: { outcomes: ["Mid-range"] },
    example: "Curl to the elbow for a mid-range jumper",
  }),
  /* ---------------- floor spots ---------------- */
  T({
    id: "elbow", name: "Elbow", category: "landmark",
    aliases: ["elbow", "elbows", "left elbow", "right elbow"],
    definition: "Where the free-throw line meets a lane line; there is one on each side.",
    spots: ["left_elbow", "right_elbow"],
  }),
  T({
    id: "high_post", name: "High post", category: "landmark",
    aliases: ["high post", "nail", "free throw line", "foul line", "middle of the zone"],
    definition: "The area along the free-throw line between the elbows.",
    spots: ["high_post", "left_elbow", "right_elbow"],
  }),
  T({
    id: "low_post", name: "Low post / Block", category: "landmark",
    aliases: ["low post", "block", "blocks", "post", "on the block"],
    definition: "The area on either lane line near the basket.",
    spots: ["left_block", "right_block"],
    index: { concepts: ["Post"] },
  }),
  T({
    id: "slot", name: "Slot", category: "landmark",
    aliases: ["slot", "slots", "guard spot", "lane line extended"],
    definition: "The perimeter spot between the top of the key and the wing, lined up with a lane line.",
    spots: ["left_slot", "right_slot"],
  }),
  T({
    id: "wing", name: "Wing", category: "landmark",
    aliases: ["wing", "wings", "free throw line extended"],
    definition: "The perimeter spot at the free-throw line extended on either side.",
    spots: ["left_wing", "right_wing"],
  }),
  T({
    id: "corner", name: "Corner", category: "landmark",
    aliases: ["corner", "corners", "deep corner"],
    definition: "The perimeter spot where the sideline meets the baseline.",
    spots: ["left_corner", "right_corner"],
  }),
  T({
    id: "top_of_key", name: "Top of the key / Point", category: "landmark",
    aliases: ["top of the key", "top", "the point"],
    definition: "The perimeter spot straight out from the rim.",
    spots: ["top"],
  }),
  T({
    id: "dunker_spot", name: "Dunker spot", category: "landmark",
    aliases: ["dunker", "dunker spot", "dunkers", "baseline lane"],
    definition: "Just outside the lane along the baseline on either side of the rim, where a big waits for a drop-off pass.",
    spots: ["left_dunker", "right_dunker"],
  }),
  T({
    id: "short_corner", name: "Short corner", category: "landmark",
    aliases: ["short corner", "short corners"],
    definition: "Along the baseline halfway between the lane and the corner; a soft spot against zones.",
    spots: ["left_short_corner", "right_short_corner"],
  }),
  /* ---------------- defenses ---------------- */
  T({
    id: "man_to_man", name: "Man-to-man", category: "defense",
    aliases: ["man to man", "man", "m2m", "man defense", "versus man", "vs man", "against man"],
    definition: "Each defender guards one offensive player.",
    how: "Screens and cuts are the main ways to create an advantage against it.",
    index: { defenses: ["Man to man"] },
    example: "Quick hitter against man-to-man with a back screen",
  }),
  T({
    id: "zone_2_3", name: "2-3 zone", category: "defense",
    aliases: ["2 3 zone", "23 zone", "2 3 defense", "2 3"],
    definition: "Zone defense with two defenders at the top and three along the baseline.",
    how: "Attack the gaps: the high post, the short corners and the corners behind the bottom defenders; overload one side and reverse the ball.",
    spots: ["high_post", "left_short_corner", "right_short_corner", "left_corner", "right_corner"],
    related: ["flash", "high_low", "skip_pass"],
    index: { defenses: ["2-3 zone"] },
    example: "Baseline inbound play against a 2-3 zone",
  }),
  T({
    id: "zone_3_2", name: "3-2 zone", category: "defense",
    aliases: ["3 2 zone", "32 zone", "3 2 defense"],
    definition: "Zone defense with three defenders across the perimeter and two near the basket.",
    how: "Attack the corners, the short corners and the middle of the lane behind the top three.",
    spots: ["left_corner", "right_corner", "high_post"],
    related: ["flash", "corner_3"],
    index: { defenses: ["3-2 zone"] },
    example: "Overload the corner against a 3-2 zone",
  }),
  T({
    id: "zone_1_3_1", name: "1-3-1 zone", category: "defense",
    aliases: ["1 3 1 zone", "131 zone", "1 3 1 defense", "1 3 1"],
    definition: "Zone defense with one defender at the top, three across the free-throw line and one on the baseline.",
    how: "Start with two guards in the slots, attack the corners and the baseline behind the middle line.",
    spots: ["left_corner", "right_corner", "left_slot", "right_slot"],
    related: ["corner_3", "skip_pass"],
    index: { defenses: ["1-3-1 zone"] },
    example: "Two-guard front against a 1-3-1 zone for a corner three",
  }),
  T({
    id: "switching", name: "Switching defense", category: "defense",
    aliases: ["switching", "switch everything", "switches", "versus switching"],
    definition: "Defenders trade assignments on screens instead of fighting through them.",
    how: "Slip screens, ghost screens and post up the mismatch.",
    related: ["slip", "ghost"],
    index: { defenses: ["Switching"] },
  }),
  T({
    id: "denial", name: "Denial / Pressure man", category: "defense",
    aliases: ["denial", "deny", "overplay", "tight man", "pressure man", "face guard"],
    definition: "Defenders play in the passing lanes to stop easy catches.",
    how: "Backdoor cuts, back screens and dribble handoffs punish it.",
    related: ["backdoor", "dho"],
    index: { defenses: ["Tight / denial"] },
  }),
  /* ---------------- situations ---------------- */
  T({
    id: "blob", name: "BLOB (baseline out of bounds)", category: "situation",
    aliases: ["blob", "baseline out of bounds", "baseline inbound", "baseline inbounds", "under the basket inbound", "under out of bounds", "baseline oob", "inbound under the basket"],
    definition: "An inbound play from the baseline under the basket the offense is attacking.",
    needs: "One player out of bounds with the ball on the baseline; the other four start on the floor, usually in a box, stack, line or diamond.",
    how: "Screens free a cutter to the rim or a shooter to the corner; the inbounder passes and then steps in bounds.",
    spots: ["baseline_inbound_left", "baseline_inbound_right"],
    related: ["box", "stack", "diamond"],
    index: { category: "BLOB", concepts: ["BLOB"] },
    example: "Box BLOB against a 2-3 zone for a corner three",
  }),
  T({
    id: "slob", name: "SLOB (sideline out of bounds)", category: "situation",
    aliases: ["slob", "sideline out of bounds", "sideline inbound", "sideline inbounds", "sideline oob", "side out"],
    definition: "An inbound play from the sideline in the front court.",
    needs: "One player out of bounds with the ball on the sideline; the other four set up to get the ball in and flow into an action.",
    how: "A screen or zipper cut gets the ball in bounds, followed by a second action for a shot.",
    spots: ["sideline_inbound_left", "sideline_inbound_right"],
    related: ["zipper", "stagger"],
    index: { category: "SLOB", concepts: ["SLOB"] },
    example: "Sideline inbound with a stagger for a wing three",
  }),
  T({
    id: "press_break_1_2_2", name: "Press break vs 1-2-2", category: "situation",
    aliases: ["press break 1 2 2", "1 2 2 press break", "1 2 2 press", "break the 1 2 2", "3 4 court press break"],
    definition: "Breaking a 1-2-2 full or three-quarter court press.",
    needs: "An inbounder, two guards to receive, a player flashing to the middle of the backcourt and a deep player near half court.",
    how: "Inbound to a guard, look middle, reverse to the inbounder stepping in, and attack up the opposite sideline before the trap arrives.",
    spots: ["backcourt_inbound", "backcourt_left", "backcourt_right", "backcourt_middle", "half_court_middle"],
    related: ["press_break", "swing"],
    index: { category: "Press Break", defenses: ["Full court press"] },
    example: "Press break against a 1-2-2 press with a middle flash",
  }),
  T({
    id: "press_break_1_2_1_1", name: "Press break vs 1-2-1-1 (diamond press)", category: "situation",
    aliases: ["press break 1 2 1 1", "1 2 1 1 press break", "1 2 1 1 press", "diamond press", "break the diamond press", "1 2 1 1"],
    definition: "Breaking a 1-2-1-1 full-court press that traps the first pass.",
    needs: "An inbounder, a receiver on each side, a middle flash and a deep outlet near half court.",
    how: "Inbound away from the trap, pass back to the inbounder behind the ball, reverse and look to the middle or the far sideline.",
    spots: ["backcourt_inbound", "backcourt_left", "backcourt_right", "backcourt_middle", "half_court_left", "half_court_right"],
    related: ["press_break", "swing"],
    index: { category: "Press Break", defenses: ["Full court press"] },
    example: "Press break against a 1-2-1-1 press, reversing through the inbounder",
  }),
  T({
    id: "press_break", name: "Press break", category: "situation",
    aliases: ["press break", "break the press", "press breaker", "full court press break", "beat the press", "versus the press"],
    definition: "A plan to get the ball inbounds and across half court against full-court pressure.",
    needs: "An inbounder, outlets on both sides, a middle flash and a deep player.",
    how: "Pass ahead of the trap, use the middle, and reverse the ball; the play ends when the ball crosses half court with an advantage.",
    spots: ["backcourt_inbound", "backcourt_left", "backcourt_right", "backcourt_middle", "half_court_middle"],
    index: { category: "Press Break", defenses: ["Full court press"] },
    example: "Simple press break with a middle flash and a sideline outlet",
  }),
  T({
    id: "ato", name: "ATO (after timeout)", category: "situation",
    aliases: ["ato", "after timeout", "after time out", "out of a timeout", "timeout play"],
    definition: "A set play called in a timeout, usually with one clear shot in mind.",
    index: { concepts: ["Set"] },
    example: "After-timeout play for a three off a flare screen",
  }),
  T({
    id: "quick_hitter", name: "Quick hitter", category: "situation",
    aliases: ["quick hitter", "quick hit", "quickie", "set play"],
    definition: "A short set play, usually two or three actions, designed to get one specific shot fast.",
    index: { concepts: ["Set"] },
    example: "Quick hitter for a layup off a back screen",
  }),
  T({
    id: "last_shot", name: "Last shot / End of clock", category: "situation",
    aliases: ["last shot", "end of quarter", "end of game", "buzzer", "last second", "need a 3", "game winner", "under 5 seconds", "under 10 seconds"],
    definition: "A play for the final possession of a period, when the shot has to come at a set time.",
    index: { concepts: ["Set"], time_pressure: "Last shot" },
    example: "Last-shot play for a three with five seconds left",
  }),
] as const;

const BY_ID = new Map(GLOSSARY.map((t) => [t.id, t]));
export const glossaryTerm = (id: string): GlossaryTerm | undefined => BY_ID.get(id);

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5",
  threes: "3s", "3pt": "3 point", "3pts": "3 point", pointer: "pointer",
};

/** Lowercase, strip punctuation, and write number words as digits so "Five-Out" and "5 out" match. */
export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => NUMBER_WORDS[w] ?? w)
    .join(" ")
    .trim();
}

type Phrase = { phrase: string; termId: string };
const PHRASES: Phrase[] = GLOSSARY.flatMap((t) =>
  [t.name, ...t.aliases].map((a) => ({ phrase: normalizePhrase(a), termId: t.id })),
)
  .filter((p) => p.phrase.length > 0)
  // Longest phrase first so "horns action" wins over "horns".
  .sort((a, b) => b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase));

/**
 * Glossary entries a coach's wording refers to, in the order they appear.
 * Longer phrases claim their words first, so "corner 3 point shot" is the
 * shot, not the "corner" floor spot.
 */
export function matchTerms(text: string): GlossaryTerm[] {
  let hay = ` ${normalizePhrase(text)} `;
  const found: { at: number; id: string }[] = [];
  for (const p of PHRASES) {
    const needle = ` ${p.phrase} `;
    let at = hay.indexOf(needle);
    while (at >= 0) {
      found.push({ at, id: p.termId });
      // Blank the claimed words (keeping positions) so shorter phrases cannot reuse them.
      hay = `${hay.slice(0, at + 1)}${"#".repeat(p.phrase.length)}${hay.slice(at + 1 + p.phrase.length)}`;
      at = hay.indexOf(needle);
    }
  }
  const seen = new Set<string>();
  const out: GlossaryTerm[] = [];
  for (const f of found.sort((a, b) => a.at - b.at)) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    const term = BY_ID.get(f.id);
    if (term) out.push(term);
  }
  return out;
}

/** Matched entries plus the entries they point to, capped so the model context stays small. */
export function retrieveTerms(text: string, limit = 14): GlossaryTerm[] {
  const direct = matchTerms(text);
  const out = [...direct];
  const seen = new Set(direct.map((t) => t.id));
  for (const t of direct) {
    for (const id of t.related ?? []) {
      if (out.length >= limit) break;
      const rel = BY_ID.get(id);
      if (rel && !seen.has(id)) {
        seen.add(id);
        out.push(rel);
      }
    }
  }
  return out.slice(0, limit);
}

/** One entry as compact text for the model. */
export function termBrief(t: GlossaryTerm): string {
  const start = t.start
    ? ` Typical start: ${Object.entries(t.start).map(([p, s]) => `${p} ${s}`).join(", ")}.`
    : "";
  return [
    `[${t.id}] ${t.name} (${t.category}): ${t.definition}`,
    t.needs ? ` Needs: ${t.needs}` : "",
    t.how ? ` Runs: ${t.how}` : "",
    t.counters ? ` Counters: ${t.counters}` : "",
    t.spots?.length ? ` Spots: ${t.spots.join(", ")}.` : "",
    start,
  ].join("");
}

/** Search for the browsable glossary: every word must appear in the name, aliases or definition. */
export function searchGlossary(query: string, category?: TermCategory | null): GlossaryTerm[] {
  const words = normalizePhrase(query).split(" ").filter(Boolean);
  return GLOSSARY.filter((t) => {
    if (category && t.category !== category) return false;
    if (!words.length) return true;
    const hay = normalizePhrase([t.name, ...t.aliases, t.definition].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

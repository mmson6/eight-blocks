import type { LiveCard } from "@eightblocks/contracts";
import type { Turn } from "../out/turns";

/** One line that the search of an iPhone finds. */
export interface Found {
  /** The address of the page in our app. */
  readonly opens: string;
  readonly title: string;
  readonly text: string;
  readonly picture: string;
}

/** What stands on the phone outside of our app: orders on the lock screen, its search, Siri. */
export interface OutsidePhone {
  /** The address of this phone at Apple. A card tells our server with it where it is. */
  setPhone(token: string | null): void;
  /** Only an iPhone: with it our server begins a card while the app is closed. */
  liveToken(): string | null;
  /** Puts an order on the lock screen, or changes the one that is there. */
  show(card: LiveCard): Promise<void>;
  /** Exactly these, and nothing else of ours. */
  keepOnly(cards: readonly LiveCard[]): Promise<void>;
  /** All that the search of the phone may find of ours. */
  toSearch(all: readonly Found[]): void;
  setSayings(all: readonly Turn<string>[]): void;
  hasWidget(): Promise<boolean>;
  /** An Android phone draws our widgets again at these moments. */
  wakeWidgets(moments: readonly number[]): void;
}

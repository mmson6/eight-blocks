import { pathOf, sendPhoto } from "@eightblocks/contracts";
import { LARGEST_FILE_MB } from "@eightblocks/core/live";
import { ApiError, newKey, sendFile, wentWrong } from "@eightblocks/phone/api/ask";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Box } from "@eightblocks/phone/kit/box";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { asJpeg } from "@eightblocks/phone/platform/photo";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { paths } from "../paths";

const MOST = 6;

interface OnePhoto {
  readonly key: string;
  /** On this phone. */
  readonly uri: string;
  /** On our server. null: it is still on its way. */
  readonly id: string | null;
}
interface Few {
  readonly all: readonly OnePhoto[];
  readonly wrong: string | null;
}
const NONE: Few = { all: [], wrong: null };
/** Each report has its own, as long as its page is open. One of them can lie below another: "What is off?" below "Please stop drinking it". */
const photos = makeShared<{
  readonly of: Readonly<Record<string, Few>>;
  /** The report for which the camera is open. */
  readonly open: string;
}>({ of: {}, open: "" });
const change = (about: string, how: (now: Few) => Partial<Few>): void =>
  photos.set(({ of }) => {
    const now = of[about];
    // Its page is closed.
    return now ? { of: { ...of, [about]: { ...now, ...how(now) } } } : {};
  });

/** Each one goes up at once, so "Send" is quick at the end (docs/WORDS.md, part 6). */
export async function addPhoto(number: string, uri: string): Promise<void> {
  const { of, open: about } = photos.now();
  if ((of[about]?.all.length ?? 0) >= MOST) return;
  const key = newKey();
  change(about, ({ all }) => ({ all: [...all, { key, uri, id: null }], wrong: null }));
  try {
    const { id } = await sendFile<{ id: string }>(
      pathOf(sendPhoto, { params: { number } }),
      await asJpeg(uri),
      "image/jpeg",
    );
    change(about, ({ all }) => ({ all: all.map((p) => (p.key === key ? { ...p, id } : p)) }));
  } catch (error) {
    change(about, ({ all }) => ({
      all: all.filter((p) => p.key !== key),
      wrong:
        !(error instanceof ApiError) || error.code === "invalid_request"
          ? `We cannot read this file. Please send a photo, JPG or PNG, up to ${LARGEST_FILE_MB} MB.`
          : wentWrong(error),
    }));
  }
}
const takeAway = (about: string, key: string): void =>
  change(about, ({ all }) => ({ all: all.filter((p) => p.key !== key), wrong: null }));

/** The photos of one report, from the first one to "Send". The next report about the same bag begins without any. */
export function usePhotos(about: string) {
  const mine = photos.useNow().of[about]?.all ?? NONE.all;
  useEffect(() => {
    photos.set(({ of }) => ({ of: { ...of, [about]: NONE } }));
    return () =>
      photos.set(({ of: { [about]: _, ...others } }) => ({
        of: others,
      }));
  }, [about]);
  return {
    about,
    ids: mine.flatMap((p) => (p.id ? [p.id] : [])),
    first: mine[0]?.uri ?? null,
    count: mine.length,
    isSending: mine.some((p) => p.id === null),
  };
}

/** "Add a photo" (App 5.24, 5.39, 5.41). */
export function Photos({
  number,
  about,
  help,
  title = "Add a photo",
}: {
  readonly number: string;
  /** The report, as `usePhotos` got it. */
  readonly about: string;
  readonly help?: string | undefined;
  readonly title?: string;
}) {
  const go = useGo();
  const { all, wrong } = photos.useNow().of[about] ?? NONE;
  return (
    <Box gap={10}>
      {all.length > 0 ? (
        <Box row wrap gap={10}>
          {all.map((p, i) => (
            <One key={p.key} photo={p} at={i + 1} onTakeAway={() => takeAway(about, p.key)} />
          ))}
        </Box>
      ) : null}
      {all.length < MOST ? (
        <Rows>
          <Row
            icon="camera"
            title={all.length > 0 ? "Add another" : title}
            sub={all.length > 0 ? undefined : help}
            onPress={() => {
              photos.set({ open: about });
              go(paths.photo(number));
            }}
          />
        </Rows>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Box>
  );
}

function One({
  photo: p,
  at,
  onTakeAway,
}: {
  readonly photo: OnePhoto;
  readonly at: number;
  readonly onTakeAway: () => void;
}) {
  return (
    <View style={{ width: 84, height: 84, borderRadius: 22, overflow: "hidden", backgroundColor: "#4A4A48" }}>
      <Photo
        source={{ uri: p.uri }}
        style={{ width: "100%", height: "100%", opacity: p.id ? 1 : 0.5 }}
        alt={`What you sent, ${at}`}
      />
      {p.id ? (
        <Press
          label={`Take photo ${at} away`}
          onPress={onTakeAway}
          round={15}
          style={{
            position: "absolute",
            top: 5,
            right: 5,
            width: 30,
            height: 30,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(20,20,20,0.6)",
          }}
        >
          <Icon name="close" size={16} color="#FFFFFF" stroke={2.3} />
        </Press>
      ) : (
        <Box at="center" spread="center" style={{ position: "absolute", inset: 0 }}>
          <ActivityIndicator color="#FFFFFF" accessibilityLabel="Sending…" />
        </Box>
      )}
    </View>
  );
}

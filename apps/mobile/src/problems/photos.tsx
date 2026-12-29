import { pathOf, sendPhoto } from "@eightblocks/contracts";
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
const photos = makeShared<{
  readonly about: string;
  readonly all: readonly OnePhoto[];
  readonly wrong: string | null;
}>({ about: "", all: [], wrong: null });

/** Each one goes up at once, so "Send" is quick at the end (docs/WORDS.md, part 6). */
export async function addPhoto(number: string, uri: string): Promise<void> {
  if (photos.now().all.length >= MOST) return;
  const key = newKey();
  photos.set((now) => ({ all: [...now.all, { key, uri, id: null }], wrong: null }));
  try {
    const { id } = await sendFile<{ id: string }>(
      pathOf(sendPhoto, { params: { number } }),
      await asJpeg(uri),
      "image/jpeg",
    );
    photos.set((now) => ({ all: now.all.map((p) => (p.key === key ? { ...p, id } : p)) }));
  } catch (error) {
    photos.set((now) => ({
      all: now.all.filter((p) => p.key !== key),
      wrong:
        !(error instanceof ApiError) || error.code === "invalid_request"
          ? "We cannot read this file. Please send a photo, JPG or PNG, up to 10 MB."
          : wentWrong(error),
    }));
  }
}
const takeAway = (key: string): void =>
  photos.set((now) => ({ all: now.all.filter((p) => p.key !== key), wrong: null }));

/** The photos of one report, from the first one to "Send". Another report begins without any. */
export function usePhotos(about: string) {
  const now = photos.useNow();
  useEffect(() => {
    if (photos.now().about !== about) photos.set({ about, all: [], wrong: null });
  }, [about]);
  const mine = now.about === about ? now.all : [];
  return {
    ids: mine.flatMap((p) => (p.id ? [p.id] : [])),
    first: mine[0]?.uri ?? null,
    count: mine.length,
    isSending: mine.some((p) => p.id === null),
    clear: () => photos.reset(),
  };
}

/** "Add a photo" (App 5.24, 5.39, 5.41). */
export function Photos({
  number,
  help,
  title = "Add a photo",
}: {
  readonly number: string;
  readonly help?: string | undefined;
  readonly title?: string;
}) {
  const go = useGo();
  const { all, wrong } = photos.useNow();
  return (
    <Box gap={10}>
      {all.length > 0 ? (
        <Box row wrap gap={10}>
          {all.map((p, i) => (
            <One key={p.key} photo={p} at={i + 1} />
          ))}
        </Box>
      ) : null}
      {all.length < MOST ? (
        <Rows>
          <Row
            icon="camera"
            title={all.length > 0 ? "Add another" : title}
            sub={all.length > 0 ? undefined : help}
            onPress={() => go(paths.photo(number))}
          />
        </Rows>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Box>
  );
}

function One({ photo: p, at }: { readonly photo: OnePhoto; readonly at: number }) {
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
          onPress={() => takeAway(p.key)}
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

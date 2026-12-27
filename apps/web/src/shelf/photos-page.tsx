"use client";

import { type CoffeeSheet, pathOf, sendShopPicture, setCoffeePhotos } from "@eightblocks/contracts";
import { Icon, IconButton, Muted, Row, SmallTitle, Split, Stack, Text } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { sendPicture } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { Cutter } from "./cutter";

const MOST = 8;
const WHY = {
  text_in_picture: "There is a price or a web address in the picture.",
  not_yours: "This photo belongs to somebody else.",
  too_small: "It is too small to look good.",
  not_coffee: "We do not see your coffee in it.",
} as const;

/** The photos of a coffee, the first one on every page (Web 8.13). */
export function CoffeePhotos({ shop, coffee }: { readonly shop: string; readonly coffee: CoffeeSheet }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const { busy, wrong, run } = useCall();
  const { photos } = coffee;
  const put = (list: readonly { readonly id?: string; readonly upload?: string }[]) =>
    askApi(setCoffeePhotos, { params: { shop, id: coffee.id }, body: { photos: [...list] } });
  const keep = () => photos.map(({ id }) => ({ id }));
  const change = (list: readonly { readonly id: string }[]) =>
    run(async () => {
      await put(list.map(({ id }) => ({ id })));
      router.refresh();
    });
  const move = (i: number, to: number) => {
    const list = [...photos];
    const [one] = list.splice(i, 1);
    if (one) list.splice(to, 0, one);
    void change(list);
  };
  const add = (picture: File) =>
    run(async () => {
      const { id } = await sendPicture(
        pathOf(sendShopPicture, { params: { shop, what: "coffee" } }),
        picture,
      );
      await put([...keep(), { upload: id }]);
      setFile(null);
      router.refresh();
    });
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Stack gap={20}>
          <Stack gap={4}>
            <SmallTitle as="h2">What works</SmallTitle>
            <Muted as="p">The whole bag, from the front, on something plain, near a window.</Muted>
          </Stack>
          <Stack gap={4}>
            <SmallTitle as="h2">What we turn away</SmallTitle>
            <Muted as="p">
              Prices or web addresses in the picture, and photos that belong to someone else.
            </Muted>
          </Stack>
          <Stack gap={4}>
            <SmallTitle as="h2">No time?</SmallTitle>
            <Muted as="p">We take photos when we visit. For the first ten roasteries it is free.</Muted>
          </Stack>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <ul className="photo-grid" aria-label="Photos">
          {photos.map((p, i) => (
            <li key={p.id}>
              <img src={p.url} alt={p.alt} className={p.turnedAway ? "photo is-off" : "photo"} />
              {p.turnedAway ? (
                <Text size={14} tone="warning">
                  Not shown. {WHY[p.turnedAway]}
                </Text>
              ) : null}
              <Row between>
                <Text strong size={14}>
                  {i === 0 ? "First photo" : `Photo ${i + 1}`}
                </Text>
                <span className="row">
                  {i > 0 ? (
                    <IconButton
                      icon="back"
                      size={18}
                      label={`Move photo ${i + 1} forward`}
                      disabled={busy}
                      onClick={() => move(i, i - 1)}
                    />
                  ) : null}
                  {i < photos.length - 1 ? (
                    <IconButton
                      icon="next"
                      size={18}
                      label={`Move photo ${i + 1} back`}
                      disabled={busy}
                      onClick={() => move(i, i + 1)}
                    />
                  ) : null}
                  <IconButton
                    icon="x"
                    size={18}
                    label={`Remove photo ${i + 1}`}
                    disabled={busy}
                    onClick={() => change(photos.filter((x) => x.id !== p.id))}
                  />
                </span>
              </Row>
            </li>
          ))}
          {photos.length < MOST && !file ? (
            <li>
              <label className="photo-grid__add">
                <Icon name="plus" size={24} />
                <span>Add a photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </label>
            </li>
          ) : null}
        </ul>
        <Wrong>{wrong}</Wrong>
        {file ? (
          <Stack gap={12} as="section">
            <SmallTitle as="h2">Cut to the right shape</SmallTitle>
            <Cutter
              key={`${file.name}${file.lastModified}`}
              file={file}
              busy={busy}
              onSave={add}
              onCancel={() => setFile(null)}
            />
          </Stack>
        ) : null}
        <Muted as="p" size={14}>
          We save it small, so it loads fast on a phone. JPG or PNG. The place where it was taken is removed.
        </Muted>
      </Stack>
    </Split>
  );
}

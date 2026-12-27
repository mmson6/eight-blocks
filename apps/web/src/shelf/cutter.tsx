"use client";

import { Button, Icon, Row, Stack } from "@eightblocks/ui";
import { useCallback, useEffect, useRef, useState } from "react";

const PREVIEW = { w: 600, h: 750 };
const FULL = { w: 1280, h: 1600 };

/** Any photo becomes a bag in the shape of our pages, four to five. Move it, make it larger, turn it (Web 8.13). */
export function Cutter({
  file,
  busy,
  onSave,
  onCancel,
}: {
  readonly file: File;
  readonly busy: boolean;
  readonly onSave: (picture: File) => void;
  readonly onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [wrong, setWrong] = useState(false);
  const [turn, setTurn] = useState(0);
  const [zoom, setZoom] = useState(1);
  /** How far it is moved, as a share of the frame. */
  const [at, setAt] = useState({ x: 0, y: 0 });
  const held = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let over = false;
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((p) => (over ? p.close() : setPicture(p)))
      .catch(() => setWrong(true));
    return () => {
      over = true;
    };
  }, [file]);

  const room = useCallback(
    (z = zoom, t = turn) => {
      if (!picture) return { x: 0, y: 0, scale: 1 };
      const [w, h] = t % 2 === 0 ? [picture.width, picture.height] : [picture.height, picture.width];
      const scale = Math.max(PREVIEW.w / w, PREVIEW.h / h) * z;
      return {
        x: Math.max(0, (w * scale - PREVIEW.w) / 2 / PREVIEW.w),
        y: Math.max(0, (h * scale - PREVIEW.h) / 2 / PREVIEW.h),
        scale,
      };
    },
    [picture, zoom, turn],
  );
  const inside = (p: { x: number; y: number }, z = zoom, t = turn) => {
    const r = room(z, t);
    return { x: Math.max(-r.x, Math.min(r.x, p.x)), y: Math.max(-r.y, Math.min(r.y, p.y)) };
  };

  const draw = useCallback(
    (on: HTMLCanvasElement, size: { w: number; h: number }) => {
      const ctx = on.getContext("2d");
      if (!ctx || !picture) return;
      const larger = size.w / PREVIEW.w;
      const { scale } = room();
      ctx.save();
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, size.w, size.h);
      ctx.translate(size.w / 2 + at.x * size.w, size.h / 2 + at.y * size.h);
      ctx.rotate((turn * Math.PI) / 2);
      ctx.scale(scale * larger, scale * larger);
      ctx.drawImage(picture, -picture.width / 2, -picture.height / 2);
      ctx.restore();
    },
    [picture, at, turn, room],
  );
  useEffect(() => {
    if (canvas.current) draw(canvas.current, PREVIEW);
  }, [draw]);

  const save = () => {
    const full = document.createElement("canvas");
    full.width = FULL.w;
    full.height = FULL.h;
    draw(full, FULL);
    full.toBlob(
      (made) => made && onSave(new File([made], "bag.jpg", { type: "image/jpeg" })),
      "image/jpeg",
      0.88,
    );
  };
  const move = (x: number, y: number) => setAt(inside({ x: at.x + x, y: at.y + y }));

  if (wrong) {
    return (
      <Stack gap={12}>
        <p className="t t--error" role="alert">
          We cannot read this file. Please send a photo, JPG or PNG.
        </p>
        <div>
          <Button look="second" small onClick={onCancel}>
            Choose another one
          </Button>
        </div>
      </Stack>
    );
  }
  return (
    <Stack gap={14}>
      <div className="cutter">
        <canvas
          ref={canvas}
          width={PREVIEW.w}
          height={PREVIEW.h}
          role="img"
          aria-label="Your photo in the shape of our pages. Move it with the arrow keys."
          tabIndex={0}
          onPointerDown={(e) => {
            held.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!held.current) return;
            const box = e.currentTarget.getBoundingClientRect();
            move((e.clientX - held.current.x) / box.width, (e.clientY - held.current.y) / box.height);
            held.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => {
            held.current = null;
          }}
          onKeyDown={(e) => {
            const step = {
              ArrowLeft: [-0.02, 0],
              ArrowRight: [0.02, 0],
              ArrowUp: [0, -0.02],
              ArrowDown: [0, 0.02],
            }[e.key];
            if (!step) return;
            e.preventDefault();
            move(step[0] ?? 0, step[1] ?? 0);
          }}
        />
      </div>
      <label className="cutter__zoom">
        <span>Larger</span>
        <input
          type="range"
          min={1}
          max={3}
          step={0.02}
          value={zoom}
          onChange={(e) => {
            const z = Number(e.target.value);
            setZoom(z);
            setAt(inside(at, z));
          }}
        />
      </label>
      <Row gap={10} wrap>
        <Button busy={busy || !picture} onClick={save}>
          Save
        </Button>
        <Button
          look="second"
          onClick={() => {
            const t = (turn + 1) % 4;
            setTurn(t);
            setAt(inside({ x: 0, y: 0 }, zoom, t));
          }}
        >
          <Icon name="repeat" size={18} />
          Turn
        </Button>
        <Button look="second" onClick={onCancel}>
          Cancel
        </Button>
      </Row>
    </Stack>
  );
}

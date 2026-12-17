import { test, expect } from '@playwright/test';

test('first frame skips bind pose, yes keeps passive arm still, world keeps hand surfaces apart', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/text-to-sign');
  const result = await page.evaluate(async () => {
    const rendererPath = '/src/components/human-renderer.ts';
    const motionPath = '/src/components/avatar-motion.ts';
    const { createHumanRenderer } = await import(rendererPath);
    const { stabilizeClip } = await import(motionPath);
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:400px;height:600px';
    document.body.append(canvas);
    const renderer = await createHumanRenderer(canvas, new AbortController().signal);
    const yes = stabilizeClip({
      ...(await (await fetch('/api/avatar/clips/yes')).json()),
      gesture: 'yes',
    });
    const world = stabilizeClip({
      ...(await (await fetch('/api/avatar/clips/world')).json()),
      gesture: 'world',
    });
    try {
      renderer.render(null, 0, 0);
      const first = renderer.render(yes, 0, 0);
      const firstImage = canvas.toDataURL();
      await new Promise((resolve) => setTimeout(resolve, 250));
      const later = renderer.render(yes, 0, 0);
      const sameImage = firstImage === canvas.toDataURL();
      let passiveMotion = 0,
        minGap = Infinity;
      for (let i = 0; i < (yes.frames.length - 1) * 3; i++) {
        const frame = renderer.render(yes, i / (yes.fps * 3), 0);
        passiveMotion = Math.max(
          passiveMotion,
          ...frame.wrists[0].map((v: number, k: number) => Math.abs(v - first.wrists[0][k])),
        );
      }
      for (let i = 0; i < (world.frames.length - 1) * 3; i++) {
        const frame = renderer.render(world, i / (world.fps * 3), 0);
        minGap = Math.min(minGap, frame.handClearance);
      }
      return { sameImage, first: first.wrists, later: later.wrists, passiveMotion, minGap };
    } finally {
      renderer.dispose();
      canvas.remove();
    }
  });
  expect(result.sameImage).toBe(true);
  expect(result.first).toEqual(result.later);
  expect(result.passiveMotion).toBeLessThan(0.00001);
  expect(result.minGap).toBeGreaterThan(0);
});

import { getElementCenter, openDesktopApp } from '../actions.mjs';

async function hover(ctx, anchor) {
  await ctx.Input.dispatchMouseEvent({
    type: 'mouseMoved',
    x: anchor.x,
    y: anchor.y,
    button: 'none'
  });
  await ctx.delay(180);
}

async function readTaskbarButtonMetrics(ctx, selector) {
  return ctx.evaluate(
    `(() => {
      const button = document.querySelector(${JSON.stringify(selector)});
      if (!(button instanceof HTMLElement)) {
        return null;
      }

      const rect = button.getBoundingClientRect();
      const tooltipStyle = getComputedStyle(button, '::after');
      const arrowStyle = getComputedStyle(button, '::before');
      const icon = button.querySelector('img, .taskbar__window-icon');
      const iconStyle = icon instanceof HTMLElement ? getComputedStyle(icon) : null;

      return {
        width: rect.width,
        height: rect.height,
        tooltipContent: tooltipStyle.content,
        tooltipOpacity: Number.parseFloat(tooltipStyle.opacity || '0'),
        tooltipBottom: tooltipStyle.bottom,
        arrowOpacity: Number.parseFloat(arrowStyle.opacity || '0'),
        iconWidth: iconStyle?.width ?? '',
        iconHeight: iconStyle?.height ?? '',
        iconBackgroundColor: iconStyle?.backgroundColor ?? '',
        iconBackgroundImage: iconStyle?.backgroundImage ?? '',
        hasInlineCopy: Boolean(
          button.querySelector('.taskbar__start-copy, .taskbar__window-copy, .taskbar__window-title, .taskbar__status')
        )
      };
    })()`
  );
}

function expectApproxEqual(actual, expected, label, tolerance = 0.5) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${label} changed unexpectedly: expected ${expected}, got ${actual}`);
  }
}

export default {
  id: 'taskbar-tooltips',
  title: 'Taskbar keeps fixed icon widths and shows tooltip labels on hover',
  dependsOn: ['desktop-shell'],
  async run(ctx) {
    const startSelector = '[data-taskbar-start]';

    await ctx.waitFor(
      async () => Boolean(await ctx.evaluate(`document.querySelector(${JSON.stringify(startSelector)}) instanceof HTMLElement`)),
      'Taskbar start button did not render'
    );

    const startBefore = await readTaskbarButtonMetrics(ctx, startSelector);
    if (!startBefore) {
      throw new Error('Unable to read start button metrics before hover');
    }
    if (startBefore.hasInlineCopy) {
      throw new Error('Taskbar start button still renders inline text copy');
    }
    if (startBefore.iconWidth !== '48px' || startBefore.iconHeight !== '48px') {
      throw new Error(`Expected 48px start icon, got ${startBefore.iconWidth} x ${startBefore.iconHeight}`);
    }
    if (startBefore.iconBackgroundImage !== 'none' || startBefore.iconBackgroundColor !== 'rgba(0, 0, 0, 0)') {
      throw new Error(
        `Expected unboxed start icon surface, got background ${startBefore.iconBackgroundColor} / ${startBefore.iconBackgroundImage}`
      );
    }

    const startCenter = await getElementCenter(ctx, startSelector, 'taskbar start button');
    await hover(ctx, startCenter);

    const startHover = await readTaskbarButtonMetrics(ctx, startSelector);
    if (!startHover) {
      throw new Error('Unable to read start button metrics after hover');
    }
    expectApproxEqual(startHover.width, startBefore.width, 'Taskbar start width');
    expectApproxEqual(startHover.height, startBefore.height, 'Taskbar start height');
    if (startHover.tooltipOpacity < 0.9 || startHover.arrowOpacity < 0.9) {
      throw new Error(`Expected visible start tooltip on hover, got opacity ${startHover.tooltipOpacity}`);
    }
    if (!String(startHover.tooltipContent).includes('Aionios')) {
      throw new Error(`Unexpected start tooltip content: ${String(startHover.tooltipContent)}`);
    }
    if (startHover.tooltipBottom === 'auto') {
      throw new Error('Expected start tooltip to render above the icon');
    }

    const { windowId } = await openDesktopApp(ctx, 'terminal');
    const windowSelector = `.taskbar__window[data-window-id="${windowId}"]`;

    await ctx.waitFor(
      async () => Boolean(await ctx.evaluate(`document.querySelector(${JSON.stringify(windowSelector)}) instanceof HTMLElement`)),
      'Terminal taskbar button did not render'
    );

    const windowBefore = await readTaskbarButtonMetrics(ctx, windowSelector);
    if (!windowBefore) {
      throw new Error('Unable to read taskbar window metrics before hover');
    }
    if (windowBefore.hasInlineCopy) {
      throw new Error('Taskbar window button still renders inline title or status copy');
    }

    const windowCenter = await getElementCenter(ctx, windowSelector, 'terminal taskbar button');
    await hover(ctx, windowCenter);

    const windowHover = await readTaskbarButtonMetrics(ctx, windowSelector);
    if (!windowHover) {
      throw new Error('Unable to read taskbar window metrics after hover');
    }
    expectApproxEqual(windowHover.width, windowBefore.width, 'Taskbar window width');
    expectApproxEqual(windowHover.height, windowBefore.height, 'Taskbar window height');
    if (windowHover.tooltipOpacity < 0.9 || windowHover.arrowOpacity < 0.9) {
      throw new Error(`Expected visible window tooltip on hover, got opacity ${windowHover.tooltipOpacity}`);
    }
    if (!String(windowHover.tooltipContent).includes('Terminal')) {
      throw new Error(`Unexpected taskbar window tooltip content: ${String(windowHover.tooltipContent)}`);
    }
    if (windowHover.tooltipBottom === 'auto') {
      throw new Error('Expected taskbar window tooltip to render above the icon');
    }
  }
};

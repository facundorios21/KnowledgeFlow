import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { checkFile, isShown, secondsToWait, splitText } from './logic';
import Manual from './Manual';

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/manual/:chapter?" element={<Manual />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('manual', () => {
  it('goes through every chapter in order', async () => {
    open('/manual');
    const seen = [screen.getByRole('heading', { level: 1 }).textContent];
    for (;;) {
      const next = screen.queryByRole('link', { name: /^Siguiente/ });
      if (!next) break;
      await userEvent.click(next);
      seen.push(screen.getByRole('heading', { level: 1 }).textContent);
    }
    expect(new Set(seen).size).toBe(15);
    expect(seen.at(-1)).toBe('Glosario');
  });

  it('remembers the chapters answered correctly, and only those', async () => {
    open('/manual/empezar');
    await userEvent.click(screen.getByRole('button', { name: 'Lo busca en internet' }));
    expect(screen.getByText('0 de 14 capítulos comprobados')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Avisa que no tiene información suficiente' }));
    expect(screen.getByText('1 de 14 capítulos comprobados')).toBeTruthy();

    cleanup();
    open('/manual/chat');
    const link = screen.getByRole('link', { name: /Para empezar/ });
    expect(within(link).getByRole('img', { name: 'Comprobado' })).toBeTruthy();
  });

  it('explains a word where it is used', async () => {
    open('/manual/empezar');
    await userEvent.click(screen.getByRole('button', { name: 'token' }));
    expect(screen.getByText(/Pase temporal/)).toBeTruthy();
  });

  it('finds words of the glossary without accents', async () => {
    open('/manual/glosario');
    await userEvent.type(screen.getByLabelText('Buscar en el glosario'), 'alucinacion');
    expect(screen.getByText('Alucinación')).toBeTruthy();
    expect(screen.queryByText('Redis')).toBeNull();
  });
});

describe('rules copied from the services', () => {
  it('cuts at natural boundaries and repeats the overlap', () => {
    // Expected values obtained with ai-service/app/document_processing/chunking.py
    const text = 'Uno dos tres. Cuatro cinco seis siete. Ocho nueve diez once doce.\n\nTrece catorce quince.';
    expect(splitText(text, 40, 10)).toEqual([
      { content: 'Uno dos tres. Cuatro cinco seis siete.', start: 0, end: 38 },
      { content: 'siete. Ocho nueve diez once doce.', start: 32, end: 65 },
      { content: 'doce.\n\nTrece catorce quince.', start: 60, end: 88 },
    ]);
  });

  it('stops at the first problem of a file', () => {
    expect(checkFile({ name: 'a.pdf', sizeMb: 1, starts: '%PDF' }).every(({ problem }) => !problem)).toBe(true);
    expect(checkFile({ name: 'a.jpg', sizeMb: 40, starts: 'ÿØ' })).toHaveLength(1);
    expect(checkFile({ name: 'a.pdf', sizeMb: 1, starts: 'MZ' }).at(-1)!.problem).toMatch(/Executables/);
  });

  it('only shows answers that cite a real source', () => {
    expect(isShown(true, [1], 2)).toBe(true);
    expect(isShown(true, [], 2)).toBe(false);
    expect(isShown(true, [7], 2)).toBe(false);
    expect(isShown(false, [1], 2)).toBe(false);
  });

  it('waits for the next minute of the clock after the limit', () => {
    expect(secondsToWait(10, 10, 15, 60)).toBe(0);
    expect(secondsToWait(11, 10, 15, 60)).toBe(45);
  });
});

// Story Mode: progress, the single sitting and the license.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cumulative, Exam, violations } from '../src/rules.js';
import { CHAPTERS, Story, summary } from '../src/story.js';

const memory = () => { const kept = {}; return { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }; };
const result = (score, n = 1, practice = false) => ({ score, violations: n, practice });
const play = (story, scores) => scores.forEach((s, i) => { if (i) story.nextChapter(); story.record(true, result(s)); });

test('six chapters without a break earn the badge and the average', () => {
  const store = memory();
  const story = new Story(store);
  story.start();
  play(story, [100, 90, 80, 95, 85, 91]);
  assert.ok(story.finished && story.graduation.sitting);
  assert.deepEqual(summary(story.graduation), { average: 90.2, letter: 'A', sitting: true, violations: 6, fixed: 0, mode: 'Exam Mode' });
  assert.deepEqual(new Story(store).license, story.license, 'saved');
});

test('a retry or a trip to the menu ends the sitting, not the progress', () => {
  for (const stop of [(s) => { s.record(false, result(60)); s.retry(); s.record(true, result(75)); }, (s) => { s.record(true, result(80)); s.retry(); s.record(true, result(75)); }, (s) => { s.leave(); s.start(); s.record(true, result(75)); }]) {
    const story = new Story(memory());
    story.start();
    play(story, [90, 90]);
    story.nextChapter();
    stop(story);
    assert.equal(story.active.chapter, 2);
    assert.equal(story.next, 3);
    for (let i = 3; i < 6; i++) { story.nextChapter(); story.record(true, result(90)); }
    assert.equal(story.graduation.sitting, false);
  }
});

test('a failed chapter does not open the next one', () => {
  const story = new Story(memory());
  story.start();
  story.record(false, result(40));
  assert.equal(story.cleared, false);
  assert.equal(story.next, 0);
  assert.equal(story.best[0], null);
  story.retry();
  story.record(true, result(80));
  assert.ok(story.cleared);
  story.retry();
  story.record(false, result(50));
  assert.ok(story.cleared, 'passed before');
  assert.equal(story.best[0].score, 80);
});

test('progress is resumed; starting over keeps the best scores and allows a new sitting', () => {
  const store = memory();
  const first = new Story(store);
  first.start();
  play(first, [90, 80]);
  const later = new Story(store);
  assert.equal(later.next, 2);
  later.start();
  assert.equal(later.scenario, 'MS');
  assert.equal(later.sessionRun, null);
  later.leave();
  later.startOver();
  later.start();
  assert.equal(later.scenario, 'LOT');
  assert.equal(later.best[0].score, 90);
  play(later, [72, 72, 72, 72, 72, 72]);
  assert.ok(later.license.sitting);
  assert.equal(summary(later.license).average, 72, 'the scores of that sitting, not the best ones');
  later.retry();
  later.record(true, result(100));
  assert.equal(later.graduation.sitting, false);
  assert.ok(later.license.sitting, 'the badge is not lost');
});

test('damaged or blocked storage starts a fresh story', () => {
  for (const text of ['{', '5', '{"next":4}', '{"next":9,"best":[{"score":"x"}],"license":{"records":[]}}']) {
    const story = new Story({ getItem: () => text, setItem() {} });
    assert.deepEqual([story.next, story.license], [0, null], text);
  }
  const blocked = new Story({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
  blocked.start();
  blocked.record(true, result(90));
  assert.equal(blocked.next, 1);
});

test('the last chapter has two parts on one score', () => {
  const story = new Story(memory());
  story.active = { chapter: 5, part: 0 };
  assert.deepEqual([story.scenario, story.upcoming], ['GA', 'CITY']);
  story.nextPart();
  assert.deepEqual([story.scenario, story.upcoming], ['CITY', null]);
  assert.equal(CHAPTERS.length, 6);
  const exam = new Exam();
  exam.time = 50;
  exam.deduct('stop', 5, 'x');
  exam.count('stops', false);
  exam.following.charged = true;
  exam.nextPart();
  assert.deepEqual([exam.score, exam.log.length, exam.tally.stops.done, exam.time, exam.following.charged], [95, 1, 1, 50, false]);
});

test('grades, and speeding counted by stretch', () => {
  assert.deepEqual([70, 79.9, 80, 90, 69].map((s) => cumulative([s]).letter), ['C', 'C', 'B', 'A', 'D']);
  const second = (time) => ({ kind: 'speeding', points: 1, message: '', time });
  assert.equal(violations([second(1), second(2), second(3), second(20)]).length, 2);
});

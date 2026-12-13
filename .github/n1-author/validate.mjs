// Run against a separate checkout of the actual policy repository, without credentials.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const local=path=>import(pathToFileURL(resolve(path)));
const {makeSourceRecord,verifySourceRecord,dateInfo}=await local('scripts/n1-automation.mjs');
const {validatePractice,validatePracticeQuestion,getAllLessonQuestions}=await local('src/lib/practice.ts');
const {validatePracticeSource}=await local('scripts/lib/practiceSource.ts');
const {validateContent}=await local('scripts/validate-content.ts');
const {draft,source,stamp}=JSON.parse(readFileSync(0,'utf8'));
const {lesson,reviewFocus}=draft.daily, date=lesson.date;
const {lessonPlanDay}=await local('src/lib/lessonCalendar.ts');
const plan=dateInfo(date);
assert(plan.inPlan&&lessonPlanDay(date)?.cycle===2&&plan.day>=6&&plan.day===lesson.day&&draft.date===date);
const record=verifySourceRecord(makeSourceRecord(date,stamp,source));
assert.equal(record.markdown,source);
assert(source.includes(lesson.title)&&source.includes(lesson.subtitle));
for(const field of ['paragraphs','translations','analysis']) {
  const lines=lesson.immersion[field];
  assert(lines.length>0&&lines.length===lesson.immersion.paragraphs.length&&lines.every(x=>x.trim()&&source.includes(x)));
}
assert.deepEqual(lesson.immersion.paragraphs,lesson.reading.paragraphs);
assert.deepEqual(reviewFocus.map(x=>x.type).sort(),['語彙','文法','読解'].sort());
validatePracticeQuestion(lesson.reading.question,'main');
assert.equal(!!lesson.practice,!!plan.daysRemaining);
if(lesson.practice){
  const p=lesson.practice;
  assert.equal(p.sourcePath,'n1-source/'+date+'.md');
  validatePractice(p,'candidate',date,plan.day);
  validatePracticeSource(p,pathToFileURL(process.argv[2]+'/'));
}
const {lessons}=validateContent();
const existing=lessons.filter(x=>x.date<date);
const key=q=>[q.prompt,...q.options.toSorted()].join('|').normalize('NFKC').replace(/\s+/g,'');
const ids=new Set(),questions=new Set();
for(const old of existing) for(const {question:q} of getAllLessonQuestions(old)){
  ids.add(q.id);questions.add(key(q));
}
for(const {question:q} of getAllLessonQuestions(lesson)){
  assert(!questions.has(key(q))&&!ids.has(q.id)&&q.id.startsWith(date+'-'));
  assert([q.prompt,...q.options].every(t=>source.includes(t)));
  questions.add(key(q));ids.add(q.id);
}
console.log(JSON.stringify({sourceSha256:record.sha256,sourceBytes:record.bytes,previousLessons:existing.length}));

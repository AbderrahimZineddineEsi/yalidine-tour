/**
 * Interactive "Check Yourself" quiz component with deterministic option shuffling,
 * instant feedback, and completion tracking.
 */

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffledOrder(n, seedStr) {
  let state = hashStr(seedStr) || 1;
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function mountQuiz({ container, sectionId, questions, onComplete }) {
  const box = document.createElement("div");
  box.className = "quiz-box";

  const answered = new Set();
  const score = { correct: 0, total: questions.length };

  box.innerHTML = `
    <div class="quiz-header">
      <h4>Check Yourself</h4>
      <span class="mono" style="font-size:12px;color:var(--text-muted)" data-quiz-score>0 / ${questions.length} answered</span>
    </div>
  `;

  const scoreLabel = box.querySelector("[data-quiz-score]");

  questions.forEach((q, qi) => {
    const qDiv = document.createElement("div");
    qDiv.className = "quiz-q";

    const prompt = document.createElement("div");
    prompt.className = "quiz-prompt";
    prompt.textContent = `${qi + 1}. ${q.prompt}`;

    const opts = document.createElement("div");
    opts.className = "quiz-options";

    const explain = document.createElement("div");
    explain.className = "quiz-explain";
    explain.hidden = true;

    const perm = shuffledOrder(q.options.length, `${sectionId}:${qi}:${q.prompt.slice(0, 24)}`);
    const mappedAnswer = perm.indexOf(q.answer);

    perm.forEach((origIdx, dispIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-opt";
      btn.textContent = q.options[origIdx];
      btn.addEventListener("click", () => {
        if (answered.has(qi)) return;
        answered.add(qi);
        const allBtns = opts.querySelectorAll("button");
        allBtns.forEach((b, idx) => {
          b.disabled = true;
          if (idx === mappedAnswer) b.classList.add("correct");
        });
        const isCorrect = dispIdx === mappedAnswer;
        if (isCorrect) {
          score.correct += 1;
        } else {
          btn.classList.add("wrong");
        }
        explain.innerHTML = `<strong>${isCorrect ? "Correct." : "Not quite."}</strong> ${q.explanation}`;
        explain.hidden = false;
        scoreLabel.textContent = `${answered.size} / ${questions.length} answered (${score.correct} correct)`;
        if (answered.size === questions.length && onComplete) {
          onComplete(sectionId, score);
        }
      });
      opts.appendChild(btn);
    });

    qDiv.append(prompt, opts, explain);
    box.appendChild(qDiv);
  });

  container.appendChild(box);
  return box;
}

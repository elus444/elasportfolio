function projectMatch(text, profile) {
  const value = text.toLowerCase();
  return profile.projects.find(
    (project) =>
      value.includes(project.name.toLowerCase()) || value.includes(project.id.toLowerCase()),
  );
}

function projectCards(projects) {
  return projects.map((project) => ({
    type: 'project',
    project: {
      id: project.id,
      name: project.name,
      category: project.category,
      description: project.description,
      skills: project.cardSkills,
      repository: project.repository,
    },
  }));
}

const STOP_WORDS = new Set(
  (
    'a an and are as at be but by can could did do does for from get give has have how i if in is it its ' +
    'me my of on or please show tell that the their them there these they this to was we what when where ' +
    'which who whom why will with would you your about any some more also her she he his elham jemal'
  ).split(' '),
);

function tokens(text) {
  return (text.toLowerCase().match(/[a-z0-9+#.]+/g) || [])
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

function stem(word) {
  return word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word;
}

function formatRole(role) {
  return (
    role.role + ' at ' + role.organization + ' (' + role.dates + '): ' + role.highlights.join(' ')
  );
}

function experienceAnswer(facts, query) {
  const roles = facts.experience.filter((role) => {
    const text = (role.organization + ' ' + role.role).toLowerCase();
    if (/icog|i-cog/.test(query)) return text.includes('icog');
    if (/insa|intern|security agency/.test(query)) return text.includes('insa');
    return true;
  });
  const list = roles.length ? roles : facts.experience;
  return {
    text:
      (list.length === facts.experience.length
        ? 'Here is the work experience from the resume. '
        : '') + list.map(formatRole).join(' '),
    cards: [],
  };
}

function educationAnswer(facts) {
  const { degree, institution, dates } = facts.education;
  return { text: degree + ' at ' + institution + ' (' + dates + ').', cards: [] };
}

function skillsAnswer(facts) {
  const skills = Object.entries(facts.skills)
    .map(([category, items]) => category + ': ' + items.join(', '))
    .join('. ');
  return { text: 'The resume lists these skills. ' + skills + '.', cards: [] };
}

function aboutAnswer(profile, facts) {
  const latest = facts.experience[0];
  return {
    text:
      profile.name +
      ' is a ' +
      profile.role +
      ' based in ' +
      profile.location +
      '. ' +
      facts.summary +
      (latest
        ? ' Most recently: ' +
          latest.role +
          ' at ' +
          latest.organization +
          ' (' +
          latest.dates +
          ').'
        : ''),
    cards: [],
  };
}

function contactAnswer(profile, facts) {
  const contact = {
    name: profile.name,
    email: facts.contact.email,
    phone: facts.contact.phone,
    location: profile.contact.location,
    github: facts.contact.github,
    availability: facts.contact.openToRemote,
  };
  return {
    text:
      'You can reach ' +
      profile.name +
      ' at ' +
      facts.contact.email +
      ' or ' +
      facts.contact.phone +
      '. Location: ' +
      profile.contact.location +
      '. Open to remote work ' +
      facts.contact.openToRemote +
      '.',
    cards: [{ type: 'contact', contact }],
  };
}

function projectAnswer(profile, facts, match) {
  if (match) {
    const resumeProject = facts.projects.find((project) => project.id === match.id);
    let text =
      match.name +
      ' is ' +
      match.category +
      '. ' +
      (resumeProject?.highlights.join(' ') || match.description);
    text += ' Its stack includes ' + (resumeProject?.stack || match.stack).join(', ') + '.';
    if (resumeProject) text += ' The live project is ' + resumeProject.demo + '.';
    return { text, cards: projectCards([match]) };
  }
  return {
    text:
      'Here are ' +
      profile.name +
      '’s selected projects: ' +
      profile.projects.map((project) => project.name + ' — ' + project.category).join('; ') +
      '. Ask about any of them for details.',
    cards: projectCards(profile.projects),
  };
}

// Searches every resume sentence for the words in the question, so specific questions
// ("did she use Kubernetes?", "what is the MRR?") still get a grounded answer.
function searchResume(query, profile, facts) {
  const chunks = [];
  facts.experience.forEach((role) =>
    role.highlights.forEach((text) =>
      chunks.push({
        text: text + ' (' + role.role + ' at ' + role.organization + ')',
        weight: 1.2,
      }),
    ),
  );
  facts.projects.forEach((project) => {
    const title = project.title.split(':')[0];
    project.highlights.forEach((text) => chunks.push({ text: title + ': ' + text, weight: 1 }));
    chunks.push({ text: title + ' stack: ' + project.stack.join(', ') + '.', weight: 0.8 });
  });
  Object.entries(facts.skills).forEach(([category, items]) =>
    chunks.push({ text: category + ': ' + items.join(', ') + '.', weight: 0.8 }),
  );
  chunks.push({ text: facts.summary, weight: 0.6 });

  const wanted = new Set(tokens(query).map(stem));
  if (!wanted.size) return [];
  return chunks
    .map((chunk) => {
      const have = new Set(tokens(chunk.text).map(stem));
      let hits = 0;
      wanted.forEach((word) => {
        if (have.has(word)) hits += 1;
      });
      return { ...chunk, score: hits * chunk.weight };
    })
    .filter((chunk) => chunk.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export function answerFromKnowledge({ messages, profile, facts }) {
  const latestUser = [...messages].reverse().find((message) => message.role === 'user');
  const query = (latestUser?.content || '').toLowerCase();
  const match = projectMatch(query, profile);

  if (
    /\b(contact|e-?mail|phone|number|reach|hire|hiring|connect|availab\w*|remote|linkedin|github|call)\b/.test(
      query,
    )
  ) {
    return contactAnswer(profile, facts);
  }

  if (match) return projectAnswer(profile, facts, match);

  if (
    /\b(education|degree|university|college|school|graduat\w*|studied|study|b\.?sc)\b/.test(query)
  ) {
    return educationAnswer(facts);
  }

  if (
    /\b(experience|experiences|career|job|jobs|employment|employer|work history|work|worked|working|icog|i-cog|insa|internship|intern|role|roles|position|company|companies|resume|cv|background)\b/.test(
      query,
    )
  ) {
    return experienceAnswer(facts, query);
  }

  if (
    /\b(projects?|portfolio|built|apps?|applications?|demos?|repos?|repositor\w*)\b/.test(query)
  ) {
    return projectAnswer(profile, facts, null);
  }

  if (
    /\b(skills?|stack|tech|technolog\w*|tools?|languages?|frameworks?|good at|proficient|expertise|specializ\w*)\b/.test(
      query,
    )
  ) {
    return skillsAnswer(facts);
  }

  if (
    /\b(who|about|introduce|yourself|summary|overview|bio|describe)\b/.test(query) ||
    /\bwhat (do|does) (you|she|he|elham)\b/.test(query) ||
    /\bwhat('s| is) (she|he|elham|your|her)\b.*\b(do|about|doing)\b/.test(query) ||
    /\btell me\b/.test(query)
  ) {
    return aboutAnswer(profile, facts);
  }

  if (/^\s*(hi|hello|hey|hola|good (morning|afternoon|evening)|yo|sup)\b/.test(query)) {
    return {
      text:
        'Hi! I can tell you about ' +
        profile.name +
        '’s work experience, skills, projects, education, or how to contact her. What would you like to know?',
      cards: [],
    };
  }

  const found = searchResume(query, profile, facts);
  if (found.length) {
    return { text: found.map((chunk) => chunk.text).join(' '), cards: [] };
  }

  const overview = aboutAnswer(profile, facts);
  return {
    text:
      'I could not find that exact detail in the resume, but here is the short version. ' +
      overview.text +
      ' You can also reach ' +
      profile.name +
      ' at ' +
      facts.contact.email +
      '.',
    cards: [],
  };
}

export async function streamText(text, write, signal, delayMs = 14) {
  const pieces = text.match(/\S+\s*/g) || [text];
  for (const piece of pieces) {
    if (signal?.aborted) return;
    write(piece);
    if (delayMs > 0) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, delayMs);
        if (!signal) return;
        const onAbort = () => {
          clearTimeout(timer);
          resolve();
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
}

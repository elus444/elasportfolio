export function createPortfolioTools(profile, facts) {
  const getContactInfo = () => ({
    type: 'contact',
    contact: {
      name: profile.name,
      email: profile.contact.email,
      phone: facts.contact.phone,
      location: profile.contact.location,
      github: profile.contact.github,
      availability: facts.contact.openToRemote,
    },
  });

  const listProjects = () => ({
    type: 'projects',
    projects: profile.projects.map(projectCard),
  });

  const getProjectDetails = (id) => {
    const project = profile.projects.find((item) => item.id === id);
    if (!project) return null;
    return {
      type: 'project',
      project: {
        ...projectCard(project),
        detailCategory: project.detailCategory,
        detailDescription: project.detailDescription,
        stack: project.stack,
      },
    };
  };

  const getSkills = () => ({
    type: 'skills',
    skills: profile.skills,
    resumeSkills: facts.skills,
  });

  return {
    get_contact_info: getContactInfo,
    list_projects: listProjects,
    get_project_details: (args) => getProjectDetails(args?.id),
    get_skills: getSkills,
  };
}

function projectCard(project) {
  return {
    id: project.id,
    name: project.name,
    category: project.category,
    description: project.description,
    skills: project.cardSkills,
    repository: project.repository,
  };
}

export function createToolDefinitions(profile) {
  const projectIds = profile.projects.map((project) => project.id);
  return [
    {
      type: 'function',
      name: 'get_contact_info',
      description: 'Return the profile contact details and remote-work availability.',
      strict: true,
      parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    },
    {
      type: 'function',
      name: 'list_projects',
      description: 'Return the portfolio project cards with technologies and repository links.',
      strict: true,
      parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    },
    {
      type: 'function',
      name: 'get_project_details',
      description: 'Return full details for one portfolio project.',
      strict: true,
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', enum: projectIds } },
        required: ['id'],
        additionalProperties: false,
      },
    },
    {
      type: 'function',
      name: 'get_skills',
      description: 'Return the skills listed in the portfolio and resume.',
      strict: true,
      parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
    },
  ];
}

export function runPortfolioTool(tools, name, rawArguments) {
  const tool = tools[name];
  if (!tool) throw new Error('Unknown portfolio tool');
  const args = typeof rawArguments === 'string' ? JSON.parse(rawArguments || '{}') : rawArguments;
  if (name === 'get_project_details' && !args?.id) throw new Error('Project id is required');
  return name === 'get_project_details' ? tool(args) : tool();
}

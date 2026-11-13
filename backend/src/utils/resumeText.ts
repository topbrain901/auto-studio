function clean(value: unknown) {
  return String(value ?? "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\s+/g, " ").trim();
}

function linesOf(value: unknown) {
  if (Array.isArray(value)) return value.map(clean).filter(Boolean);
  const text = clean(value);
  return text ? [text] : [];
}

export function resumePlainText(resumeJson: unknown) {
  if (!resumeJson || typeof resumeJson !== "object" || Array.isArray(resumeJson)) return "";
  const resume = resumeJson as Record<string, unknown>;
  const lines: string[] = [];
  const name = clean(resume.name);
  if (name) lines.push(name);
  const title = [resume.title, resume.headline_stack].map(clean).filter(Boolean).join(" | ");
  if (title) lines.push(title);
  const contact = clean(resume.contact);
  if (contact) lines.push(contact);

  const summary = linesOf(resume.summary).join(" ");
  if (summary) lines.push("", "Professional Summary", summary);

  const skills = Array.isArray(resume.core_skills) ? resume.core_skills : [];
  if (skills.length) {
    lines.push("", "Skills");
    for (const row of skills) {
      const skill = row && typeof row === "object" ? row as Record<string, unknown> : {};
      const category = clean(skill.category);
      const items = clean(skill.items);
      if (category || items) lines.push(category ? `${category}: ${items}` : items);
    }
  }

  const experience = Array.isArray(resume.experience) ? resume.experience : [];
  if (experience.length) {
    lines.push("", "Work Experience");
    for (const entry of experience) {
      const job = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
      const role = clean(job.display_role || job.role);
      if (role) lines.push("", role);
      const meta = clean(job.company_line)
        || [job.company, job.location, job.dates].map(clean).filter(Boolean).join(" | ");
      if (meta) lines.push(meta);
      const roleDescription = clean(job.role_description);
      if (roleDescription) lines.push(`Role Summary: ${roleDescription}`);
      const technologies = clean(job.technologies);
      if (technologies) lines.push(`Technologies: ${technologies}`);
      for (const bullet of linesOf(job.bullets)) lines.push(`- ${bullet}`);
    }
  }

  const education = Array.isArray(resume.education) ? resume.education : [];
  if (education.length) {
    lines.push("", "Education");
    for (const entry of education) {
      const school = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
      const degree = clean(school.degree);
      if (degree) lines.push(degree);
      const details = [school.school, school.location, school.dates].map(clean).filter(Boolean).join(" | ");
      if (details) lines.push(details);
    }
  }

  return lines.join("\n").trim();
}

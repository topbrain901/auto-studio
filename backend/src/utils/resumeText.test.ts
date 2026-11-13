import { describe, expect, it } from "vitest";
import { resumePlainText } from "./resumeText.js";

describe("resume plain text", () => {
  it("renders the stored resume sections without markdown markers", () => {
    expect(resumePlainText({
      name: "Jane Doe",
      title: "Senior Engineer",
      contact: "jane@example.test",
      summary: ["Builds **APIs**."],
      core_skills: [{ category: "Languages", items: "TypeScript" }],
      experience: [{
        role: "Engineer",
        company: "Acme",
        dates: "2020–2024",
        bullets: ["Shipped billing"],
      }],
      education: [{ degree: "B.S. Computer Science", school: "State" }],
    })).toBe([
      "Jane Doe",
      "Senior Engineer",
      "jane@example.test",
      "",
      "Professional Summary",
      "Builds APIs.",
      "",
      "Skills",
      "Languages: TypeScript",
      "",
      "Work Experience",
      "",
      "Engineer",
      "Acme | 2020–2024",
      "- Shipped billing",
      "",
      "Education",
      "B.S. Computer Science",
      "State",
    ].join("\n"));
  });

  it("returns an empty string when no resume content was stored", () => {
    expect(resumePlainText(null)).toBe("");
    expect(resumePlainText([])).toBe("");
  });
});

(() => {
  "use strict";

  const DB_NAME = "promptly-local-db";
  const DB_VERSION = 1;
  const WORKSPACE_KEY = "workspace";
  const SETTINGS_KEY = "settings";
  const BACKUP_FILE = "prompts-workspace.json";
  const PROJECT_COLORS = ["#a58cf4", "#68c9b5", "#e7b66c", "#e78f9b", "#77a9e8", "#c18edb"];
  const $ = (selector) => document.querySelector(selector);

  let db;
  let workspace = { version: 1, updatedAt: new Date().toISOString(), projects: [] };
  let settings = { directoryHandle: null };
  let activeProjectId = null;
  let activeFilter = "all";
  let searchTerm = "";
  let editingProjectId = null;
  let editingPromptId = null;
  let folderSyncTimer = null;
  let folderWriting = false;
  let folderWriteQueued = false;

  const el = {
    homeScreen: $("#homeScreen"), homeProjectList: $("#homeProjectList"), homeEmpty: $("#homeEmpty"),
    projectList: $("#projectList"), projectCount: $("#projectCount"),
    welcomePanel: $("#welcomePanel"), projectView: $("#projectView"), searchView: $("#searchView"),
    breadcrumbProject: $("#breadcrumbProject"), projectTitle: $("#projectTitle"),
    projectDescription: $("#projectDescription"), projectEyebrow: $("#projectEyebrow"),
    promptStat: $("#promptStat"), updatedStat: $("#updatedStat"), favoriteStat: $("#favoriteStat"),
    visiblePromptCount: $("#visiblePromptCount"), promptGrid: $("#promptGrid"),
    emptyPrompts: $("#emptyPrompts"), emptyTitle: $("#emptyTitle"), emptyDescription: $("#emptyDescription"),
    searchInput: $("#searchInput"), searchGrid: $("#searchGrid"), searchSummary: $("#searchSummary"),
    emptySearch: $("#emptySearch"), storageStatus: $("#storageStatus"), storageDot: $("#storageDot"),
    folderButtonLabel: $("#folderButtonLabel"), storageHelp: $("#storageHelp"), projectModal: $("#projectModal"),
    projectForm: $("#projectForm"), projectModalTitle: $("#projectModalTitle"),
    projectNameInput: $("#projectNameInput"), projectDescriptionInput: $("#projectDescriptionInput"),
    promptModal: $("#promptModal"), promptForm: $("#promptForm"), promptModalTitle: $("#promptModalTitle"),
    promptTitleInput: $("#promptTitleInput"), promptDescriptionInput: $("#promptDescriptionInput"),
    promptContentInput: $("#promptContentInput"), promptTagsInput: $("#promptTagsInput"),
    importInput: $("#importInput"), toastContainer: $("#toastContainer")
  };

  function uid() {
    return (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB indisponível"));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("data")) database.createObjectStore("data");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Não foi possível abrir o armazenamento"));
    });
  }

  function dbGet(key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("data", "readonly");
      const request = tx.objectStore("data").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function dbSet(key, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("data", "readwrite");
      tx.objectStore("data").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Falha ao salvar"));
      tx.onabort = () => reject(tx.error || new Error("Gravação cancelada"));
    });
  }

  function loadFallback() {
    try {
      const raw = localStorage.getItem("promptly-workspace");
      if (raw) workspace = normalizeWorkspace(JSON.parse(raw));
    } catch (error) {
      console.warn("Falha ao ler dados locais:", error);
    }
  }

  function normalizeWorkspace(value) {
    if (!value || !Array.isArray(value.projects)) throw new Error("Arquivo de backup inválido.");
    return {
      version: 1,
      updatedAt: value.updatedAt || new Date().toISOString(),
      projects: value.projects.map((project) => ({
        id: String(project.id || uid()),
        name: String(project.name || "Projeto sem nome").slice(0, 70),
        description: String(project.description || "").slice(0, 180),
        color: project.color || PROJECT_COLORS[0],
        createdAt: project.createdAt || new Date().toISOString(),
        updatedAt: project.updatedAt || new Date().toISOString(),
        prompts: Array.isArray(project.prompts) ? project.prompts.map((prompt) => ({
          id: String(prompt.id || uid()),
          title: String(prompt.title || "Prompt sem título").slice(0, 100),
          description: String(prompt.description || "").slice(0, 180),
          content: String(prompt.content || ""),
          tags: Array.isArray(prompt.tags) ? prompt.tags.map(String).slice(0, 12) : [],
          favorite: Boolean(prompt.favorite),
          createdAt: prompt.createdAt || new Date().toISOString(),
          updatedAt: prompt.updatedAt || new Date().toISOString()
        })) : []
      }))
    };
  }

  async function initialize() {
    try {
      db = await openDatabase();
      const saved = await dbGet(WORKSPACE_KEY);
      const savedSettings = await dbGet(SETTINGS_KEY);
      if (saved) workspace = normalizeWorkspace(saved);
      else {
        loadFallback();
        await dbSet(WORKSPACE_KEY, workspace);
      }
      if (savedSettings) settings = { ...settings, ...savedSettings };
      $("#storageStatus").textContent = "Salvo neste navegador";
    } catch (error) {
      loadFallback();
      $("#storageStatus").textContent = "Modo de compatibilidade";
      console.warn(error);
    }
    activeProjectId = null;
    render();
    updateFolderStatus();
    registerServiceWorker();
  }

  function currentProject() {
    return workspace.projects.find((project) => project.id === activeProjectId) || null;
  }

  async function persist() {
    workspace.updatedAt = new Date().toISOString();
    try {
      if (db) await dbSet(WORKSPACE_KEY, workspace);
      else localStorage.setItem("promptly-workspace", JSON.stringify(workspace));
      $("#storageStatus").textContent = "Salvo neste navegador";
      $("#storageDot").classList.remove("pending");
    } catch (error) {
      try {
        localStorage.setItem("promptly-workspace", JSON.stringify(workspace));
        $("#storageStatus").textContent = "Salvo no armazenamento local";
      } catch (fallbackError) {
        toast("Não foi possível salvar no navegador. Exporte um backup.", "error");
      }
    }
    scheduleFolderSync();
  }

  function toast(message, type = "success") {
    const item = document.createElement("div");
    item.className = "toast " + type;
    item.textContent = message;
    el.toastContainer.append(item);
    window.setTimeout(() => item.remove(), 6000);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function formatRelative(dateValue) {
    if (!dateValue) return "—";
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return "—";
    const diff = Math.max(0, Date.now() - date.getTime());
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "Agora";
    if (minutes < 60) return minutes + " min";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + " h";
    const days = Math.floor(hours / 24);
    if (days < 7) return days + " d";
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  }

  function render() {
    renderProjectList();
    const hasSearch = searchTerm.trim().length > 0;
    const project = currentProject();
    const isHome = !hasSearch && !project;

    el.homeScreen.classList.toggle("hidden", !isHome);
    document.querySelector(".app-shell").classList.toggle("hidden", isHome);
    el.welcomePanel.classList.add("hidden");
    el.projectView.classList.toggle("hidden", !project || hasSearch);
    el.searchView.classList.toggle("hidden", !hasSearch);
    $("#newPromptButton").disabled = !project || hasSearch;

    if (isHome) {
      renderHomeProjects();
      return;
    }
    if (hasSearch) {
      el.breadcrumbProject.textContent = "Busca";
      renderSearch();
      return;
    }
    renderProject();
  }

  function renderHomeProjects() {
    el.homeProjectList.innerHTML = workspace.projects.map((project) => `
      <button class="home-project-item" type="button" data-home-project-id="${escapeHTML(project.id)}">
        ${escapeHTML(project.name)}
      </button>`).join("");
    el.homeEmpty.classList.toggle("hidden", workspace.projects.length > 0);
  }

  function renderProjectList() {
    el.projectCount.textContent = workspace.projects.length;
    if (!workspace.projects.length) {
      el.projectList.innerHTML = '<div class="sidebar-empty">Seus projetos aparecerão aqui.</div>';
      return;
    }
    el.projectList.innerHTML = workspace.projects.map((project) => `
      <button class="project-item ${project.id === activeProjectId && !searchTerm ? "active" : ""}" data-project-id="${escapeHTML(project.id)}">
        <span class="project-symbol" style="--project-color:${escapeHTML(project.color)}"></span>
        <span class="project-item-name">${escapeHTML(project.name)}</span>
        <span class="project-item-count">${project.prompts.length}</span>
      </button>`).join("");
  }

  function renderProject() {
    const project = currentProject();
    if (!project) return;
    el.breadcrumbProject.textContent = project.name;
    el.projectTitle.textContent = project.name;
    el.projectDescription.textContent = project.description || "Organize aqui os prompts relacionados a este projeto.";
    el.projectEyebrow.textContent = "PROJETO · " + String(project.name).toLocaleUpperCase("pt-BR");
    el.promptStat.textContent = project.prompts.length;
    el.updatedStat.textContent = formatRelative(project.updatedAt);
    el.favoriteStat.textContent = project.prompts.filter((prompt) => prompt.favorite).length;
    const visible = project.prompts.filter((prompt) => activeFilter === "all" || prompt.favorite);
    el.visiblePromptCount.textContent = visible.length;
    el.promptGrid.innerHTML = visible.map((prompt) => renderPromptCard(prompt)).join("");
    const empty = visible.length === 0;
    el.emptyPrompts.classList.toggle("hidden", !empty);
    el.promptGrid.classList.toggle("hidden", empty);
    if (project.prompts.length === 0) {
      el.emptyTitle.textContent = "Nenhum prompt por aqui ainda";
      el.emptyDescription.textContent = "Adicione seu primeiro prompt para começar a montar sua biblioteca.";
      $("#emptyCreateButton").classList.remove("hidden");
    } else {
      el.emptyTitle.textContent = "Nenhum favorito encontrado";
      el.emptyDescription.textContent = "Marque prompts com a estrela para encontrá-los rapidamente.";
      $("#emptyCreateButton").classList.add("hidden");
    }
    document.querySelectorAll(".filter-tab").forEach((button) => button.classList.toggle("active", button.dataset.filter === activeFilter));
  }

  function renderPromptCard(prompt, projectName = null) {
    const tags = prompt.tags.slice(0, 4).map((tag) => '<span class="tag">' + escapeHTML(tag) + '</span>').join("");
    return `<article class="prompt-card" data-prompt-id="${escapeHTML(prompt.id)}">
      ${projectName ? '<p class="prompt-project-label">' + escapeHTML(projectName) + '</p>' : ""}
      <div class="prompt-card-top"><h3>${escapeHTML(prompt.title)}</h3><button class="small-icon favorite ${prompt.favorite ? "active" : ""}" data-action="favorite" title="Favoritar" aria-label="Favoritar prompt">${prompt.favorite ? "★" : "☆"}</button></div>
      ${prompt.description ? '<p class="prompt-description">' + escapeHTML(prompt.description) + '</p>' : ""}
      <div class="prompt-preview">${escapeHTML(prompt.content)}</div>
      <div class="prompt-card-bottom"><div class="tags">${tags}</div><div class="card-actions">
        <button class="small-icon copy" data-action="copy" title="Copiar prompt" aria-label="Copiar prompt">⧉</button>
        <button class="small-icon" data-action="edit" title="Editar prompt" aria-label="Editar prompt">✎</button>
        <button class="small-icon" data-action="delete" title="Excluir prompt" aria-label="Excluir prompt">⌫</button>
      </div></div>
    </article>`;
  }

  function renderSearch() {
    const query = searchTerm.trim().toLocaleLowerCase("pt-BR");
    const matches = [];
    workspace.projects.forEach((project) => project.prompts.forEach((prompt) => {
      const haystack = [prompt.title, prompt.description, prompt.content, prompt.tags.join(" "), project.name].join(" ").toLocaleLowerCase("pt-BR");
      if (haystack.includes(query)) matches.push({ project, prompt });
    }));
    el.searchSummary.textContent = matches.length + (matches.length === 1 ? " prompt encontrado" : " prompts encontrados") + ' para "' + searchTerm.trim() + '".';
    el.searchGrid.innerHTML = matches.map(({ project, prompt }) => renderPromptCard(prompt, project.name)).join("");
    el.searchGrid.classList.toggle("hidden", matches.length === 0);
    el.emptySearch.classList.toggle("hidden", matches.length > 0);
  }

  function openProjectModal(project = null) {
    editingProjectId = project?.id || null;
    el.projectModalTitle.textContent = project ? "Editar projeto" : "Novo projeto";
    el.projectNameInput.value = project?.name || "";
    el.projectDescriptionInput.value = project?.description || "";
    showModal(el.projectModal);
    el.projectNameInput.focus();
  }

  function openPromptModal(prompt = null) {
    if (!currentProject()) return;
    editingPromptId = prompt?.id || null;
    el.promptModalTitle.textContent = prompt ? "Editar prompt" : "Novo prompt";
    el.promptTitleInput.value = prompt?.title || "";
    el.promptDescriptionInput.value = prompt?.description || "";
    el.promptContentInput.value = prompt?.content || "";
    el.promptTagsInput.value = (prompt?.tags || []).join(", ");
    showModal(el.promptModal);
    el.promptTitleInput.focus();
  }

  function showModal(modal) {
    modal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeModal(modal) {
    modal.classList.add("hidden");
    if (document.querySelectorAll(".modal-backdrop:not(.hidden)").length === 0) document.body.style.overflow = "";
  }

  function createProject(name, description) {
    const project = {
      id: uid(), name, description, color: PROJECT_COLORS[workspace.projects.length % PROJECT_COLORS.length],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), prompts: []
    };
    workspace.projects.unshift(project);
    activeProjectId = null;
    activeFilter = "all";
    searchTerm = "";
    el.searchInput.value = "";
  }

  async function handleProjectSubmit(event) {
    event.preventDefault();
    const name = el.projectNameInput.value.trim();
    if (!name) return;
    const description = el.projectDescriptionInput.value.trim();
    const wasEditing = Boolean(editingProjectId);
    if (wasEditing) {
      const project = workspace.projects.find((item) => item.id === editingProjectId);
      if (project) {
        project.name = name;
        project.description = description;
        project.updatedAt = new Date().toISOString();
      }
    } else {
      createProject(name, description);
    }
    await persist();
    closeModal(el.projectModal);
    render();
    toast(wasEditing ? "Projeto atualizado." : "Projeto criado.");
    editingProjectId = null;
  }

  async function handlePromptSubmit(event) {
    event.preventDefault();
    const project = currentProject();
    if (!project) return;
    const title = el.promptTitleInput.value.trim();
    const content = el.promptContentInput.value.trim();
    if (!title || !content) return;
    const fields = {
      title,
      description: el.promptDescriptionInput.value.trim(),
      content,
      tags: [...new Set(el.promptTagsInput.value.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 12),
      updatedAt: new Date().toISOString()
    };
    if (editingPromptId) {
      const prompt = project.prompts.find((item) => item.id === editingPromptId);
      if (prompt) Object.assign(prompt, fields);
    } else {
      project.prompts.unshift({ id: uid(), ...fields, favorite: false, createdAt: new Date().toISOString() });
    }
    project.updatedAt = new Date().toISOString();
    await persist();
    closeModal(el.promptModal);
    render();
    toast(editingPromptId ? "Prompt atualizado." : "Prompt salvo.");
    editingPromptId = null;
  }

  async function deleteProject() {
    const project = currentProject();
    if (!project) return;
    if (!confirm('Excluir o projeto "' + project.name + '" e todos os seus prompts?')) return;
    workspace.projects = workspace.projects.filter((item) => item.id !== project.id);
    activeProjectId = null;
    activeFilter = "all";
    await persist();
    render();
    toast("Projeto excluído.");
  }

  async function handlePromptAction(event) {
    const button = event.target.closest("[data-action]");
    const card = event.target.closest("[data-prompt-id]");
    if (!button || !card) return;
    const promptId = card.dataset.promptId;
    const project = workspace.projects.find((item) => item.prompts.some((prompt) => prompt.id === promptId));
    const prompt = project?.prompts.find((item) => item.id === promptId);
    if (!prompt || !project) return;
    const action = button.dataset.action;
    if (action === "copy") {
      try {
        await copyText(prompt.content);
        toast("Prompt copiado.");
      } catch (error) {
        toast("Não foi possível copiar automaticamente.", "error");
      }
    } else if (action === "edit") {
      activeProjectId = project.id;
      searchTerm = "";
      el.searchInput.value = "";
      render();
      openPromptModal(prompt);
    } else if (action === "delete") {
      if (!confirm('Excluir o prompt "' + prompt.title + '"?')) return;
      project.prompts = project.prompts.filter((item) => item.id !== promptId);
      project.updatedAt = new Date().toISOString();
      await persist();
      render();
      toast("Prompt excluído.");
    } else if (action === "favorite") {
      prompt.favorite = !prompt.favorite;
      project.updatedAt = new Date().toISOString();
      await persist();
      render();
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const success = document.execCommand("copy");
    area.remove();
    if (!success) throw new Error("copy failed");
  }

  function exportWorkspace(showToast = true) {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "prompts-workspace-backup.json";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (showToast) toast("Backup exportado.");
  }

  async function saveState() {
    await persist();
    if (settings.directoryHandle) {
      await writeFolderBackup(true);
      toast("Estado salvo no navegador e na pasta conectada.");
    } else if (!("showDirectoryPicker" in window)) {
      exportWorkspace(false);
      toast("Estado salvo no navegador e backup baixado. Para escolher a pasta, ative “Sempre perguntar onde salvar arquivos” nas configurações de Downloads do Firefox.");
    } else {
      exportWorkspace();
    }
  }

  async function importWorkspace(file) {
    try {
      const parsed = normalizeWorkspace(JSON.parse(await file.text()));
      const replace = confirm("O backup contém " + parsed.projects.length + " projeto(s). Deseja substituir os dados atuais por ele? Esta ação não pode ser desfeita.");
      if (!replace) return;
      workspace = parsed;
      activeProjectId = null;
      activeFilter = "all";
      await persist();
      render();
      toast("Backup importado.");
    } catch (error) {
      toast(error.message || "Não foi possível importar este arquivo.", "error");
    } finally {
      el.importInput.value = "";
    }
  }

  function updateFolderStatus() {
    const connected = Boolean(settings.directoryHandle);
    const supportsDirectoryPicker = typeof window.showDirectoryPicker === "function";
    el.folderButtonLabel.textContent = connected
      ? "Gerenciar pasta conectada"
      : (supportsDirectoryPicker ? "Conectar uma pasta" : "Baixar backup (Firefox)");

    if (connected) {
      el.storageStatus.textContent = "Pasta externa configurada";
      el.storageDot.classList.add("pending");
    } else if (!supportsDirectoryPicker) {
      el.storageStatus.textContent = "Backup por download";
      el.storageDot.classList.remove("pending");
    } else {
      el.storageStatus.textContent = "Salvo neste navegador";
      el.storageDot.classList.remove("pending");
    }

    if (!supportsDirectoryPicker) {
      el.storageHelp.textContent = "Firefox não permite conectar uma pasta. Para escolher onde salvar o backup, ative “Sempre perguntar onde salvar arquivos” nas configurações de Downloads.";
    } else {
      el.storageHelp.textContent = "Seus dados ficam no dispositivo. Com uma pasta conectada, o backup é atualizado automaticamente.";
    }
  }

  async function saveSettings() {
    if (db) {
      try { await dbSet(SETTINGS_KEY, settings); } catch (error) { console.warn(error); }
    }
  }

  async function connectFolder() {
    if (typeof window.showDirectoryPicker !== "function") {
      exportWorkspace(false);
      toast("Firefox não mantém pasta conectada. O backup foi baixado. Ative “Sempre perguntar onde salvar arquivos” nas configurações de Downloads para escolher a pasta nos próximos salvamentos.", "success");
      return;
    }
    try {
      if (settings.directoryHandle) {
        const permission = await settings.directoryHandle.requestPermission({ mode: "readwrite" });
        if (permission === "granted") {
          await writeFolderBackup(true);
          toast("Acesso à pasta reconectado.");
          return;
        }
      }
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      const permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        toast("Permissão de gravação não concedida.", "error");
        return;
      }
      let existing = null;
      try {
        const fileHandle = await handle.getFileHandle(BACKUP_FILE);
        const file = await fileHandle.getFile();
        existing = JSON.parse(await file.text());
      } catch (error) {
        if (error.name !== "NotFoundError") console.warn("Não foi possível ler o backup existente:", error);
      }

      if (existing) {
        const normalized = normalizeWorkspace(existing);
        const shouldImport = confirm("Já existe um arquivo " + BACKUP_FILE + " nesta pasta com " + normalized.projects.length + " projeto(s). OK = carregar o arquivo da pasta no navegador. Cancelar = manter os dados atuais e atualizar o arquivo da pasta.");
        if (shouldImport) {
          workspace = normalized;
          activeProjectId = workspace.projects[0]?.id || null;
          await persist();
        }
      }

      settings.directoryHandle = handle;
      await saveSettings();
      updateFolderStatus();
      await writeFolderBackup(true);
      toast("Pasta conectada. O backup será atualizado automaticamente.");
      render();
    } catch (error) {
      if (error.name !== "AbortError") toast("Não foi possível conectar a pasta: " + error.message, "error");
    }
  }

  function scheduleFolderSync() {
    if (!settings.directoryHandle) return;
    window.clearTimeout(folderSyncTimer);
    folderSyncTimer = window.setTimeout(() => writeFolderBackup(false), 700);
    el.storageStatus.textContent = "Alterações aguardando backup";
    el.storageDot.classList.add("pending");
  }

  async function writeFolderBackup(requestPermission) {
    const handle = settings.directoryHandle;
    if (!handle) return;
    if (folderWriting) {
      folderWriteQueued = true;
      return;
    }
    folderWriting = true;
    try {
      let permission = await handle.queryPermission({ mode: "readwrite" });
      if (permission !== "granted" && requestPermission) permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        el.storageStatus.textContent = "Autorize o acesso à pasta";
        el.storageDot.classList.add("pending");
        return;
      }
      const fileHandle = await handle.getFileHandle(BACKUP_FILE, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(workspace, null, 2));
      await writable.close();
      el.storageStatus.textContent = "Backup na pasta atualizado";
      el.storageDot.classList.remove("pending");
    } catch (error) {
      console.warn("Falha no backup da pasta:", error);
      el.storageStatus.textContent = "Falha no backup da pasta";
      el.storageDot.classList.add("pending");
      if (requestPermission) toast("Não foi possível gravar na pasta selecionada.", "error");
    } finally {
      folderWriting = false;
      if (folderWriteQueued) {
        folderWriteQueued = false;
        writeFolderBackup(false);
      }
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Service worker indisponível:", error));
    }
  }

  function attachEvents() {
    $("#newProjectButton").addEventListener("click", () => openProjectModal());
    $("#homeAddProjectButton").addEventListener("click", () => openProjectModal());
    $("#saveStateButton").addEventListener("click", saveState);
    $("#homeProjectList").addEventListener("click", (event) => {
      const item = event.target.closest("[data-home-project-id]");
      if (!item) return;
      activeProjectId = item.dataset.homeProjectId;
      activeFilter = "all";
      searchTerm = "";
      el.searchInput.value = "";
      render();
    });
    $("#homeButton").addEventListener("click", () => {
      activeProjectId = null;
      activeFilter = "all";
      searchTerm = "";
      el.searchInput.value = "";
      render();
    });
    $("#welcomeCreateButton").addEventListener("click", () => openProjectModal());
    $("#newPromptButton").addEventListener("click", () => openPromptModal());
    $("#emptyCreateButton").addEventListener("click", () => openPromptModal());
    $("#editProjectButton").addEventListener("click", () => openProjectModal(currentProject()));
    $("#deleteProjectButton").addEventListener("click", deleteProject);
    $("#exportButton").addEventListener("click", exportWorkspace);
    $("#importButton").addEventListener("click", () => el.importInput.click());
    $("#importBackupButton").addEventListener("click", () => el.importInput.click());
    $("#exportBackupButton").addEventListener("click", exportWorkspace);
    $("#connectFolderButton").addEventListener("click", connectFolder);
    $("#importInput").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) importWorkspace(file);
    });
    $("#projectForm").addEventListener("submit", handleProjectSubmit);
    $("#promptForm").addEventListener("submit", handlePromptSubmit);
    $("#projectList").addEventListener("click", (event) => {
      const item = event.target.closest("[data-project-id]");
      if (!item) return;
      activeProjectId = item.dataset.projectId;
      activeFilter = "all";
      searchTerm = "";
      el.searchInput.value = "";
      render();
      $("#sidebar").classList.remove("open");
    });
    $("#promptGrid").addEventListener("click", handlePromptAction);
    $("#searchGrid").addEventListener("click", handlePromptAction);
    document.querySelectorAll(".filter-tab").forEach((button) => button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      renderProject();
    }));
    el.searchInput.addEventListener("input", () => {
      searchTerm = el.searchInput.value;
      render();
    });
    el.importInput = $("#importInput");
    document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => closeModal(document.getElementById(button.dataset.close))));
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("mousedown", (event) => {
      if (event.target === backdrop) closeModal(backdrop);
    }));
    $("#openSidebar").addEventListener("click", () => $("#sidebar").classList.add("open"));
    $("#closeSidebar").addEventListener("click", () => $("#sidebar").classList.remove("open"));
    $("#searchInput").addEventListener("keydown", (event) => {
      if (event.key === "Escape") { el.searchInput.value = ""; searchTerm = ""; render(); }
    });
    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        el.searchInput.focus();
      }
      if (event.key === "Escape") {
        document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(closeModal);
      }
    });
    // Importação e exportação são operações locais; nenhum arquivo é enviado para a internet.
  }

  attachEvents();
  initialize();
})();
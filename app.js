// Este código assume que as variáveis de configuração do Firebase (firebaseConfig, appId, initialAuthToken)
// serão fornecidas pelo ambiente onde o app está rodando (como o Canvas).
// Para testes locais, você precisaria definir essas variáveis manualmente.

document.addEventListener('DOMContentLoaded', () => {

    // =================================================================
    // BANCO DE DADOS E ESTADO GLOBAL
    // =================================================================
    let members = []; // Cache local dos membros do Firestore
    let events = [];  // Cache local dos eventos do Firestore
    let currentMemberData = null; // Guarda os dados do membro sendo visualizado/editado

    // =================================================================
    // SELEÇÃO DE ELEMENTOS DO HTML (CACHE DO DOM)
    // =================================================================
    const elements = {
        loadingOverlay: document.getElementById('loading-overlay'),
        mainView: document.getElementById('main-view'),
        memberFormModal: document.getElementById('member-form-modal'),
        memberListModal: document.getElementById('member-list-modal'),
        calendarModal: document.getElementById('calendar-modal'),
        addEventModal: document.getElementById('add-event-modal'),
        messageModal: document.getElementById('message-modal'),
        printPreviewModal: document.getElementById('print-preview-modal'),
        memberForm: document.getElementById('member-form'),
        postSaveActions: document.getElementById('post-save-actions'),
        memberSummary: document.getElementById('member-summary'),
        printArea: document.getElementById('print-area'),
    };

    // =================================================================
    // FUNÇÕES DE CONTROLE DA INTERFACE (UI)
    // =================================================================

    function showLoading(show) {
        elements.loadingOverlay?.classList.toggle('hidden', !show);
    }

    function showMessage(title, content) {
        const messageTitle = document.getElementById('message-title');
        const messageContent = document.getElementById('message-content');
        if (messageTitle) messageTitle.textContent = title;
        if (messageContent) messageContent.textContent = content;
        if (elements.messageModal) elements.messageModal.classList.remove('hidden');
    }

    function closeAllModals() {
        document.querySelectorAll('.modal').forEach(modal => modal.classList.add('hidden'));
        elements.mainView?.classList.remove('hidden');
    }

    function resetForm() {
        elements.memberForm?.reset();
        currentMemberData = null;
        document.getElementById('form-title').textContent = 'Ficha de Cadastro de Membro';
        document.getElementById('save-button').textContent = 'Salvar Membro';
        const photoPreview = document.getElementById('photo-preview');
        const photoIcon = document.getElementById('photo-icon');
        if (photoPreview) {
            photoPreview.src = '';
            photoPreview.classList.add('hidden');
        }
        if (photoIcon) photoIcon.classList.remove('hidden');
        elements.memberForm?.classList.remove('hidden');
        elements.postSaveActions?.classList.add('hidden');
    }

    // =================================================================
    // LÓGICA DE NEGÓCIO E MANIPULAÇÃO DE DADOS
    // =================================================================

    /** Formata uma string de data (YYYY-MM-DD) para o formato DD/MM/YYYY */
    function formatDate(dateString) {
        if (!dateString || !dateString.includes('-')) return 'Não informado';
        const [year, month, day] = dateString.split('-');
        return `${day}/${month}/${year}`;
    }

    /** Busca endereço usando a API ViaCEP */
    async function fetchAddressByCep(cep) {
        cep = cep.replace(/\D/g, '');
        if (cep.length !== 8) return;
        showLoading(true);
        try {
            const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
            const data = await response.json();
            if (!data.erro) {
                document.getElementById('member-street').value = data.logradouro;
                document.getElementById('member-neighborhood').value = data.bairro;
                document.getElementById('member-city').value = data.localidade;
                document.getElementById('member-state').value = data.uf;
            }
        } catch (error) {
            console.error("Erro ao buscar CEP:", error);
        } finally {
            showLoading(false);
        }
    }

    /** Exibe o resumo do membro após salvar/editar */
    function displayMemberSummary(member) {
        currentMemberData = member; // Armazena os dados do membro atual
        const summary = `
            <h3 class="text-lg font-semibold mb-2">Ficha de ${member.name}</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                <p><strong>Nascimento:</strong> ${formatDate(member.birthdate)}</p>
                <p><strong>Telefone:</strong> ${member.phone || 'Não informado'}</p>
                <p><strong>Cargo:</strong> ${member.role || 'Não informado'}</p>
                <p><strong>Status:</strong> ${member.status || 'Não informado'}</p>
            </div>
        `;
        if (elements.memberSummary) elements.memberSummary.innerHTML = summary;
        elements.memberForm?.classList.add('hidden');
        elements.postSaveActions?.classList.remove('hidden');
    }

    /** Preenche o formulário para edição com os dados de um membro */
    function fillFormForEdit(member) {
        resetForm();
        currentMemberData = member;
        document.getElementById('form-title').textContent = 'Editar Ficha de Membro';
        document.getElementById('save-button').textContent = 'Atualizar Membro';

        // Preenche todos os campos do formulário
        for (const key in member) {
            const element = document.getElementById(`member-${key.replace(/([A-Z])/g, "-$1").toLowerCase()}`);
            if (element) {
                element.value = member[key];
            }
        }
        // Campos com nomes diferentes
        document.getElementById('member-name').value = member.name || '';
        document.getElementById('member-id-number').value = member.idNumber || '';
        document.getElementById('member-reg-number').value = member.regNumber || '';
        document.getElementById('member-id-expiry-date').value = member.expiryDate || '';

        // Endereço
        if (member.address) {
            document.getElementById('member-cep').value = member.address.cep || '';
            document.getElementById('member-street').value = member.address.street || '';
            document.getElementById('member-number').value = member.address.number || '';
            document.getElementById('member-neighborhood').value = member.address.neighborhood || '';
            document.getElementById('member-city').value = member.address.city || '';
            document.getElementById('member-state').value = member.address.state || '';
        }

        // Foto
        if (member.photo) {
            const photoPreview = document.getElementById('photo-preview');
            photoPreview.src = member.photo;
            photoPreview.classList.remove('hidden');
            document.getElementById('photo-icon').classList.add('hidden');
        }

        // Status
        if (member.status === 'Ativo') document.getElementById('status-active').checked = true;
        if (member.status === 'Inativo') document.getElementById('status-inactive').checked = true;
    }

    // =================================================================
    // LÓGICA DO CALENDÁRIO
    // =================================================================
    let currentYear = new Date().getFullYear();
    const eventTypeColors = {
        infantil: 'bg-pink-500', irmas: 'bg-purple-500', obreiros: 'bg-yellow-500',
        jovens: 'bg-blue-500', geral: 'bg-green-500', outro: 'bg-gray-500',
    };

    function renderAnnualCalendar() {
        const calendarGrid = document.getElementById('calendar-grid-container');
        const currentYearEl = document.getElementById('current-year');
        if (!calendarGrid || !currentYearEl) return;

        calendarGrid.innerHTML = '';
        currentYearEl.textContent = currentYear;
        const weekDays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

        for (let month = 0; month < 12; month++) {
            const monthDate = new Date(currentYear, month, 1);
            const monthName = monthDate.toLocaleString('pt-BR', { month: 'long' });
            let monthHTML = `<div class="p-2 border rounded-lg bg-white shadow"><h4 class="font-bold text-center text-blue-700">${monthName.charAt(0).toUpperCase() + monthName.slice(1)}</h4><div class="grid grid-cols-7 text-center text-xs font-semibold text-gray-500 my-1">${weekDays.map(d => `<span>${d}</span>`).join('')}</div><div class="grid grid-cols-7 text-center text-sm">`;
            for (let i = 0; i < monthDate.getDay(); i++) monthHTML += `<div></div>`;

            const daysInMonth = new Date(currentYear, month + 1, 0).getDate();
            for (let day = 1; day <= daysInMonth; day++) {
                const dateStr = `${currentYear}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const dayEvents = events.filter(e => e.date === dateStr);
                const birthdayMembers = members.filter(m => m.birthdate && m.birthdate.substring(5) === dateStr.substring(5));

                let eventIndicator = dayEvents.length > 0 ? `<div class="w-2 h-2 ${eventTypeColors[dayEvents[0].eventType] || 'bg-gray-500'} rounded-full mx-auto mt-1"></div>` : '';
                let birthdayIndicator = birthdayMembers.length > 0 ? `<div title="Aniversário de ${birthdayMembers.map(m => m.name).join(', ')}">🎂</div>` : `<span>${day}</span>`;

                monthHTML += `<div class="day-cell p-1 rounded-full hover:bg-gray-200 cursor-pointer relative" data-date="${dateStr}">${birthdayIndicator}${eventIndicator}</div>`;
            }
            monthHTML += `</div></div>`;
            calendarGrid.innerHTML += monthHTML;
        }

        document.querySelectorAll('.day-cell').forEach(cell => {
            cell.addEventListener('click', () => {
                document.getElementById('event-date').value = cell.getAttribute('data-date');
                elements.addEventModal?.classList.remove('hidden');
            });
        });
    }

    // =================================================================
    // CONFIGURAÇÃO DOS EVENT LISTENERS
    // =================================================================
    function setupEventListeners() {
        // Navegação principal
        document.getElementById('add-member-button')?.addEventListener('click', () => {
            resetForm();
            elements.memberFormModal?.classList.remove('hidden');
        });
        document.getElementById('view-members-button')?.addEventListener('click', () => {
            // A lista é renderizada automaticamente pelo listener do Firestore
            elements.memberListModal?.classList.remove('hidden');
        });
        document.getElementById('view-calendar-button')?.addEventListener('click', () => {
            renderAnnualCalendar();
            elements.calendarModal?.classList.remove('hidden');
        });

        // Botões de fechar e cancelar
        document.querySelectorAll('#close-button, #cancel-button, #back-to-form-button, #close-list-button, #close-calendar-button, #message-close-button, #cancel-event-button, #cancel-print-button').forEach(btn => {
            btn?.addEventListener('click', closeAllModals);
        });

        // Ações do formulário de membro
        document.getElementById('member-cep')?.addEventListener('blur', (e) => fetchAddressByCep(e.target.value));
        
        // Ações pós-salvamento
        document.getElementById('edit-member-button')?.addEventListener('click', () => {
            if (currentMemberData) {
                fillFormForEdit(currentMemberData);
                elements.memberForm?.classList.remove('hidden');
                elements.postSaveActions?.classList.add('hidden');
            }
        });

        document.getElementById('whatsapp-button')?.addEventListener('click', () => {
            if (currentMemberData) {
                const message = `*Ficha de Membro:*%0A%0A*Nome:* ${currentMemberData.name || ''}%0A*Cargo:* ${currentMemberData.role || ''}%0A*Telefone:* ${currentMemberData.phone || ''}`;
                window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
            }
        });

        // Calendário
        document.getElementById('prev-year-button')?.addEventListener('click', () => { currentYear--; renderAnnualCalendar(); });
        document.getElementById('next-year-button')?.addEventListener('click', () => { currentYear++; renderAnnualCalendar(); });
        document.getElementById('add-event-button')?.addEventListener('click', () => {
            document.getElementById('event-form').reset();
            elements.addEventModal?.classList.remove('hidden');
        });

        // Acordeões
        document.querySelectorAll('.accordion-header').forEach(header => {
            header.addEventListener('click', () => {
                const content = header.nextElementSibling;
                content.classList.toggle('hidden');
                header.querySelector('i.fas')?.classList.toggle('fa-chevron-up');
            });
        });
    }

    // =================================================================
    // INICIALIZAÇÃO E MÓDULO FIREBASE
    // =================================================================
    async function initializeApp() {
        showLoading(true);
        setupEventListeners(); // Configura os botões básicos imediatamente

        try {
            // Tenta importar os módulos do Firebase
            const { initializeApp } = await import("https://www.gstatic.com/firebasejs/9.15.0/firebase-app.js");
            const { getAuth, signInAnonymously, onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/9.15.0/firebase-auth.js");
            const { getFirestore, collection, onSnapshot, addDoc, updateDoc, doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/9.15.0/firebase-firestore.js");
            const { getStorage, ref, uploadString, getDownloadURL } = await import("https://www.gstatic.com/firebasejs/9.15.0/firebase-storage.js");

            // --- IMPORTANTE: COLE SUAS CREDENCIAIS DO FIREBASE AQUI ---
            // Substitua todo este bloco 'const firebaseConfig = { ... };'
            // pelo código que você copiou do site do Firebase.
            const firebaseConfig = {
                apiKey: "SUA_API_KEY",
                authDomain: "SEU_AUTH_DOMAIN",
                projectId: "SEU_PROJECT_ID",
                storageBucket: "SEU_STORAGE_BUCKET",
                messagingSenderId: "SEU_MESSAGING_SENDER_ID",
                appId: "SEU_APP_ID"
            };
            // -------------------------------------------------------------

            if (firebaseConfig.apiKey === "SUA_API_KEY") {
                 throw new Error("Configuração do Firebase não encontrada. Edite o arquivo app.js e adicione suas credenciais.");
            }

            const app = initializeApp(firebaseConfig);
            const db = getFirestore(app);
            const auth = getAuth(app);
            const storage = getStorage(app);
            let userId = null;

            onAuthStateChanged(auth, user => {
                if (user) {
                    userId = user.uid;
                    startFirestoreListeners(db, userId);
                    overrideEventListenersWithFirebase(db, storage, userId);
                } else {
                    signInAnonymously(auth).catch(error => {
                        console.error("Erro no login anônimo:", error);
                        showMessage("Erro de Conexão", "Não foi possível conectar ao servidor. Verifique sua internet e as configurações do Firebase.");
                        showLoading(false);
                    });
                }
            });

        } catch (error) {
            console.error("Erro ao carregar o Firebase:", error.message);
            showMessage("Erro de Inicialização", error.message);
            showLoading(false);
        }
    }

    function startFirestoreListeners(db, userId) {
        const membersColRef = collection(db, 'users', userId, 'members');
        onSnapshot(membersColRef, snapshot => {
            members = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            renderMembersList();
            showLoading(false);
        }, error => {
            console.error("Erro ao ouvir membros:", error);
            showMessage("Erro", "Não foi possível carregar os membros.");
            showLoading(false);
        });

        const eventsColRef = collection(db, 'users', userId, 'calendar_events');
        onSnapshot(eventsColRef, snapshot => {
            events = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            renderAnnualCalendar(); // Atualiza o calendário com os novos eventos
        }, error => console.error("Erro ao ouvir eventos:", error));
    }

    function renderMembersList() {
        const container = document.getElementById('members-list-container');
        if (!container) return;
        container.innerHTML = '';
        if (members.length === 0) {
            container.innerHTML = '<p class="text-center text-gray-500">Nenhum membro cadastrado.</p>';
            return;
        }
        members.forEach(member => {
            const card = document.createElement('div');
            card.className = 'bg-gray-100 p-4 rounded-lg shadow-md flex items-center space-x-4';
            card.innerHTML = `
                <img src="${member.photo || 'https://via.placeholder.com/150'}" alt="Foto" class="w-16 h-16 rounded-full object-cover bg-gray-300">
                <div class="flex-grow">
                    <h3 class="font-bold text-lg">${member.name}</h3>
                    <p class="text-sm text-gray-600">${member.role || 'Sem cargo'}</p>
                </div>
                <div class="flex space-x-2">
                    <button data-id="${member.id}" class="edit-btn p-2 rounded-full bg-blue-500 text-white hover:bg-blue-600"><i class="fas fa-edit"></i></button>
                    <button data-id="${member.id}" class="delete-btn p-2 rounded-full bg-red-500 text-white hover:bg-red-600"><i class="fas fa-trash-alt"></i></button>
                </div>
            `;
            container.appendChild(card);
        });
    }

    function overrideEventListenersWithFirebase(db, storage, userId) {
        // Salvar/Atualizar Membro
        elements.memberForm.onsubmit = async (e) => {
            e.preventDefault();
            showLoading(true);

            const formData = new FormData(elements.memberForm);
            const memberData = Object.fromEntries(formData.entries());
            memberData.address = {
                cep: memberData.cep, street: memberData.street, number: memberData.number,
                neighborhood: memberData.neighborhood, city: memberData.city, state: memberData.state
            };
            // Limpa campos de endereço do objeto principal
            ['cep', 'street', 'number', 'neighborhood', 'city', 'state'].forEach(k => delete memberData[k]);
            
            const photoFile = document.getElementById('member-photo').files[0];
            if (photoFile) {
                const photoRef = ref(storage, `users/${userId}/photos/${Date.now()}_${photoFile.name}`);
                const photoBase64 = document.getElementById('photo-preview').src;
                await uploadString(photoRef, photoBase64, 'data_url');
                memberData.photo = await getDownloadURL(photoRef);
            } else if (currentMemberData) {
                memberData.photo = currentMemberData.photo; // Mantém a foto antiga se não houver nova
            }

            try {
                if (currentMemberData && currentMemberData.id) { // Atualização
                    const memberDocRef = doc(db, 'users', userId, 'members', currentMemberData.id);
                    await updateDoc(memberDocRef, memberData);
                    memberData.id = currentMemberData.id;
                    showMessage("Sucesso!", "Membro atualizado!");
                } else { // Novo membro
                    const newDocRef = await addDoc(collection(db, 'users', userId, 'members'), memberData);
                    memberData.id = newDocRef.id;
                    showMessage("Sucesso!", "Membro cadastrado!");
                }
                displayMemberSummary(memberData);
            } catch (error) {
                console.error("Erro ao salvar membro:", error);
                showMessage("Erro", "Não foi possível salvar o membro.");
            } finally {
                showLoading(false);
            }
        };

        // Deletar Membro
        document.getElementById('members-list-container').addEventListener('click', async (e) => {
            const deleteBtn = e.target.closest('.delete-btn');
            if (deleteBtn) {
                const memberId = deleteBtn.dataset.id;
                if (confirm('Tem certeza que deseja excluir este membro?')) {
                    showLoading(true);
                    try {
                        await deleteDoc(doc(db, 'users', userId, 'members', memberId));
                        showMessage("Sucesso", "Membro excluído.");
                    } catch (error) {
                        showMessage("Erro", "Não foi possível excluir o membro.");
                    } finally {
                        showLoading(false);
                    }
                }
            }
            const editBtn = e.target.closest('.edit-btn');
            if (editBtn) {
                const memberId = editBtn.dataset.id;
                const memberToEdit = members.find(m => m.id === memberId);
                if (memberToEdit) {
                    fillFormForEdit(memberToEdit);
                    elements.memberListModal.classList.add('hidden');
                    elements.memberFormModal.classList.remove('hidden');
                }
            }
        });

        // Salvar Evento
        document.getElementById('event-form').onsubmit = async (e) => {
            e.preventDefault();
            const eventData = {
                date: document.getElementById('event-date').value,
                title: document.getElementById('event-title').value,
                eventType: document.getElementById('event-type').value,
                description: document.getElementById('event-description').value,
            };
            showLoading(true);
            try {
                await addDoc(collection(db, 'users', userId, 'calendar_events'), eventData);
                showMessage("Sucesso", "Evento salvo!");
                elements.addEventModal.classList.add('hidden');
            } catch (error) {
                showMessage("Erro", "Não foi possível salvar o evento.");
            } finally {
                showLoading(false);
            }
        };

        // Impressão
        document.getElementById('print-button').onclick = () => {
            if (currentMemberData) {
                elements.printArea.innerHTML = generatePrintContent(currentMemberData);
                elements.printPreviewModal.classList.remove('hidden');
            }
        };

        document.getElementById('confirm-print-button').onclick = () => {
            const printContent = elements.printArea.innerHTML;
            const printWindow = window.open('', '_blank');
            printWindow.document.write('<html><head><title>Imprimir Ficha</title>');
            printWindow.document.write('<link rel="stylesheet" href="style.css">'); // Link para seus estilos
            printWindow.document.write('</head><body>');
            printWindow.document.write(printContent);
            printWindow.document.write('</body></html>');
            printWindow.document.close();
            printWindow.print();
        };
    }

    function generatePrintContent(member) {
        // Função para gerar o HTML da ficha de impressão
        return `
            <div class="print-container p-4">
                <div class="text-center mb-4">
                    <h1 class="text-xl font-bold">Ficha de Membro</h1>
                </div>
                <div class="flex items-center mb-4">
                    <img src="${member.photo || 'https://via.placeholder.com/150'}" alt="Foto" class="w-24 h-24 rounded-full object-cover mr-4">
                    <div>
                        <h2 class="text-lg font-bold">${member.name}</h2>
                        <p>${member.role || 'Sem cargo'}</p>
                    </div>
                </div>
                <div class="space-y-2 text-sm">
                    <p><strong>Nascimento:</strong> ${formatDate(member.birthdate)}</p>
                    <p><strong>Telefone:</strong> ${member.phone || 'Não informado'}</p>
                    <p><strong>Email:</strong> ${member.email || 'Não informado'}</p>
                    <p><strong>Endereço:</strong> ${member.address?.street || ''}, ${member.address?.number || ''} - ${member.address?.city || ''}</p>
                </div>
            </div>
        `;
    }

    // Inicia a aplicação
    initializeApp();
});

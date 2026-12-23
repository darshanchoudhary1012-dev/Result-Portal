let records=[];
const DEFAULT_COLLEGE_NAME="Sushila Devi Bansal College of Technology Indore";
let collegeName=DEFAULT_COLLEGE_NAME;
let notice="";
    const studentTab=document.getElementById("studentTab"),adminTab=document.getElementById("adminTab");
    const studentPanel=document.getElementById("studentPanel"),adminPanel=document.getElementById("adminPanel");
    const searchInput=document.getElementById("searchInput"),resultCard=document.getElementById("resultCard"),toast=document.getElementById("toast");
    const collegeInput=document.getElementById("collegeInput");
    const noticeInput=document.getElementById("noticeInput"),noticeBar=document.getElementById("noticeBar"),studentNotice=document.getElementById("studentNotice");
    const adminLoginPanel=document.getElementById("adminLoginPanel"),adminContent=document.getElementById("adminContent");
    const adminLoginForm=document.getElementById("adminLoginForm"),adminPassword=document.getElementById("adminPassword");
    collegeInput.value=collegeName;
    collegeInput.addEventListener("input",()=>{document.getElementById("collegeName").textContent=normalizeCollegeName(collegeInput.value)});
    collegeInput.addEventListener("change",async()=>{
      collegeName=normalizeCollegeName(collegeInput.value);
      collegeInput.value=collegeName;
      try{await saveData(records,collegeName);showToast("College name saved")}
      catch(error){showToast(error.message)}
    });
    function showToast(message){toast.textContent=message;toast.classList.add("visible");setTimeout(()=>toast.classList.remove("visible"),2800)}
    async function apiRequest(url,options){
      let response;
      try{response=await fetch(url,options)}
      catch{throw new Error("Backend server se connection nahi ho raha. PowerShell me ADMIN_PASSWORD set karke node server.js chalayen.")}
      if(!(response.headers.get("content-type")||"").includes("application/json")){
        throw new Error("Backend API nahi mili. Go Live ke bajay node server.js se website chalayen.")
      }
      return{response,data:await response.json()};
    }
    function renderNotice(value,date=""){
      notice=normalize(value);
      studentNotice.textContent=notice;
      noticeBar.hidden=!notice;
      noticeInput.value=notice;
      const dateParts=normalize(date).split("-");
      const formattedDate=dateParts.length===3?dateParts.reverse().join("/"):"";
      const noticeDateElement=document.getElementById("noticeDate");
      noticeDateElement.dateTime=normalize(date);
      noticeDateElement.textContent=formattedDate;
      noticeDateElement.hidden=!formattedDate;
    }
    async function saveData(nextRecords=records,nextCollegeName=collegeName,nextNotice=notice,noticeUpdated=false){
      const{response,data}=await apiRequest("/api/data",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({records:nextRecords,collegeName:nextCollegeName,notice:nextNotice,noticeUpdated})});
      if(response.status===401)setAdminAuthenticated(false);
      if(!response.ok)throw new Error(data.error||"Could not save records");
      records=data.records;
      collegeName=data.collegeName;
      renderNotice(data.notice||"",data.noticeDate||"");
      collegeInput.value=collegeName;
    }
    async function loadData(){
      try{
        const{response,data}=await apiRequest("/api/data");
        if(!response.ok)throw new Error(data.error||"Could not load records");
        records=data.records;
        collegeName=normalizeCollegeName(data.collegeName);
        collegeInput.value=collegeName;
        document.getElementById("collegeName").textContent=collegeName;
        renderNotice(data.notice||"",data.noticeDate||"");
      }catch(error){showToast(error.message||"Could not connect to backend server")}
    }
    function setAdminAuthenticated(authenticated){
      adminLoginPanel.hidden=authenticated;
      adminContent.hidden=!authenticated;
      if(!authenticated)adminPassword.value="";
      document.getElementById("loginError").hidden=true;
    }
    async function refreshAdminSession(){
      try{
        const{response,data}=await apiRequest("/api/session");
        if(!response.ok)throw new Error(data.error||"Could not check admin session");
        setAdminAuthenticated(data.authenticated===true);
      }catch(error){setAdminAuthenticated(false);showToast(error.message||"Could not connect to backend server")}
    }
    adminLoginForm.addEventListener("submit",async event=>{
      event.preventDefault();
      const loginButton=document.getElementById("loginBtn");
      const loginError=document.getElementById("loginError");
      loginError.hidden=true;
      loginButton.disabled=true;
      try{
        const{response,data}=await apiRequest("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:adminPassword.value})});
        if(!response.ok)throw new Error(data.error||"Admin sign-in failed");
        setAdminAuthenticated(true);
        showToast("Admin sign-in successful");
      }catch(error){
        loginError.textContent=error.message||"Could not connect to backend server";
        loginError.hidden=false;
      }finally{loginButton.disabled=false}
    });
    document.getElementById("logoutBtn").addEventListener("click",async()=>{
      try{
        const{response,data}=await apiRequest("/api/logout",{method:"POST"});
        if(!response.ok)throw new Error(data.error||"Could not sign out");
        setAdminAuthenticated(false);
        showToast("Admin signed out");
      }catch(error){showToast(error.message||"Could not connect to backend server")}
    });
    document.getElementById("sendNoticeBtn").addEventListener("click",async()=>{
      const message=normalize(noticeInput.value);
      if(!message){showToast("Please type a notice before sending");return}
      try{await saveData(records,collegeName,message,true);showToast("Notice sent to students")}
      catch(error){showToast(error.message)}
    });
    document.getElementById("clearNoticeBtn").addEventListener("click",async()=>{
      try{await saveData(records,collegeName,"",true);showToast("Student notice cleared")}
      catch(error){showToast(error.message)}
    });
    function switchTab(tab){const isAdmin=tab==="admin";document.body.classList.toggle("admin-view",isAdmin);studentTab.classList.toggle("active",!isAdmin);adminTab.classList.toggle("active",isAdmin);studentPanel.classList.toggle("hidden",isAdmin);adminPanel.classList.toggle("visible",isAdmin);if(isAdmin)refreshAdminSession()}
    studentTab.addEventListener("click",()=>switchTab("student"));adminTab.addEventListener("click",()=>switchTab("admin"));
    function normalize(value){return String(value??"").trim()}
    function normalizeCollegeName(value){
      const name=normalize(value);
      return !name||name.toLowerCase()==="government college"?DEFAULT_COLLEGE_NAME:name;
    }
    function parseMarksheetWorksheet(rows){
      if(!Array.isArray(rows)||!rows.length)return [];
      let college="";
      let className="";
      let semester="";
      let year="";
      rows.forEach(row=>{
        const values=(row||[]).map(normalize);
        const title=values.find(value=>/Student Marksheet/i.test(value));
        if(title){
          college=normalizeCollegeName(title.replace(/\s*-\s*Student Marksheet\s*$/i,"").trim());
        }
        const classIndex=values.findIndex(value=>/^Class$/i.test(value));
        if(classIndex>=0)className=normalize(values[classIndex+1]);
        const semIndex=values.findIndex(value=>/^Sem$/i.test(value));
        if(semIndex>=0)semester=normalize(values[semIndex+1]);
        const yearValue=values.find(value=>/^Year\s*:/i.test(value));
        if(yearValue)year=yearValue.replace(/^Year\s*:\s*/i,"").trim();
      });
      const headerIndex=rows.findIndex(row=>{
        const values=(row||[]).map(value=>normalize(value).toLowerCase());
        return values.includes("name")&&values.includes("roll no");
      });
      if(headerIndex<0)return [];
      const header=rows[headerIndex].map(normalize);
      const nameIndex=header.findIndex(value=>/^Name$/i.test(value));
      const rollIndex=header.findIndex(value=>/^Roll\s*No$/i.test(value));
      if(nameIndex<0||rollIndex<0)return [];
      const reserved=/^(index|name|roll\s*no)$/i;
      const subjectIndexes=header.map((value,index)=>({name:value,index}))
        .filter(item=>item.index!==nameIndex&&item.index!==rollIndex&&!reserved.test(item.name)&&item.name);
      return rows.slice(headerIndex+1).map(row=>{
        const name=normalize(row[nameIndex]);
        const roll=normalize(row[rollIndex]);
        if(!name&&!roll)return null;
        const subjects=subjectIndexes.map(item=>({name:item.name,marks:Number(row[item.index])||0}));
        const total=subjects.reduce((sum,item)=>sum+item.marks,0);
        const maxMarks=subjects.length*100;
        const percentage=maxMarks?(total/maxMarks*100):0;
        const grade=percentage>=75?"A":percentage>=60?"B":percentage>=45?"C":"D";
        return{name,roll,className,semester,year,college,subjects,total,maxMarks,percentage:percentage.toFixed(2),grade,result:percentage>=33?"PASS":"FAIL"};
      }).filter(Boolean);
    }
    function findRecords(fileRows){
      return fileRows.map(row=>{
        const name=normalize(row.Name||row.name),roll=normalize(row["Roll No"]||row.RollNo||row.Roll||row.roll);
        if(!name&&!roll)return null;
        const subjects=[];
        const subjectList=normalize(row.Subjects||row["Subject Names"]);
        const marksList=normalize(row.Marks||row["Subject Marks"]);
        if(subjectList&&marksList){
          const names=subjectList.split(/[,|;]/).map(normalize).filter(Boolean);
          const marks=marksList.split(/[,|;]/).map(normalize);
          names.forEach((subject,index)=>{
            subjects.push({name:subject,marks:Number(marks[index])||0});
          });
        }else{
          Object.keys(row).forEach(key=>{
            const cleanKey=key.trim();
            if(/Marks?$/i.test(cleanKey)){
              const base=cleanKey.replace(/\s*Marks?$/i,"").trim();
              const possibleNameKeys=[
                `${base} Name`,
                `${base}Name`,
                base,
                base.replace(/\s*Marks?$/i," Subject")
              ];
              let subject=base;
              for(const nameKey of possibleNameKeys){
                const exactKey=Object.keys(row).find(candidate=>candidate.trim().toLowerCase()===nameKey.toLowerCase());
                const nameValue=exactKey?normalize(row[exactKey]):"";
                if(nameValue&&!/^subject\s*\d+$|^\d+$/.test(nameValue)){
                  subject=nameValue;
                  break;
                }
              }
              if(subject)subjects.push({name:subject,marks:Number(row[key])||0});
            }
          });
        }
        if(subjects.length===0){
          Object.keys(row).forEach(key=>{
            if(!["Name","name","Roll No","RollNo","Roll","roll","Class","class","Year","year","Total","Percentage","Grade","Result","Subjects","Subject Names","Marks","Subject Marks","College","College Name"].includes(key)){
              const value=row[key];if(value!==undefined&&value!==null&&value!=="")subjects.push({name:key.trim(),marks:Number(value)||0});
            }
          });
        }
        const total=subjects.reduce((sum,item)=>sum+Number(item.marks),0);
        const fallbackMax=subjects.length*100;
        const percentage=Number(row.Percentage)||((fallbackMax&&total)?total/fallbackMax*100:0);
        const grade=normalize(row.Grade)||(percentage>=75?"A":percentage>=60?"B":percentage>=45?"C":"D");
        const result=normalize(row.Result)||(percentage>=33?"PASS":"FAIL");
        return{name,roll,className:normalize(row.Class||row.class),year:normalize(row.Year||row.year),college:normalizeCollegeName(row.College||row["College Name"]),subjects,total:Number(row.Total)||total,maxMarks:fallbackMax,percentage:percentage.toFixed(2),grade,result};
      }).filter(Boolean);
    }
    function searchStudent(){
      const query=normalize(searchInput.value).toLowerCase();
      if(!query){showToast("Please enter a roll number");searchInput.focus();return}
      if(!records.length){showToast("No records uploaded yet. Ask the admin to upload the Excel file.");resultCard.classList.remove("visible");return}
      const match=records.find(record=>normalize(record.roll).toLowerCase()===query);
      if(!match){showToast("Record not found. Please check the roll number.");resultCard.classList.remove("visible");return}
      document.getElementById("collegeName").textContent=normalizeCollegeName(match.college||collegeName);
      document.getElementById("avatar").textContent=match.name?match.name.charAt(0).toUpperCase(): "?";
      document.getElementById("studentName").textContent=match.name||"Student";
      document.getElementById("rollNo").textContent=`Roll No: ${match.roll||"-"}`;
      document.getElementById("studentClass").textContent=`Class: ${match.className||"-"}`;
      document.getElementById("studentSemester").textContent=`Semester: ${match.semester||"-"}`;
      document.getElementById("academicYear").textContent=`Academic Year: ${match.year||"-"}`;
      document.getElementById("totalMarks").textContent=`${match.total}/${match.maxMarks||"-"}`;
      document.getElementById("percentage").textContent=`${match.percentage}%`;
      document.getElementById("overallGrade").textContent=match.grade||"-";
      document.getElementById("result").textContent=match.result||"-";
      const marksTable=document.getElementById("marksTable");
      marksTable.replaceChildren();
      match.subjects.forEach(subject=>{
        const grade=subject.marks>=75?"A":subject.marks>=60?"B":subject.marks>=45?"C":"D";
        const row=document.createElement("tr");
        const nameCell=document.createElement("td");
        nameCell.className="subject-name";
        nameCell.textContent=subject.name;
        row.append(nameCell);
        [subject.marks,100].forEach(value=>{const cell=document.createElement("td");cell.textContent=value;row.append(cell)});
        const gradeCell=document.createElement("td");
        const gradeBadge=document.createElement("span");
        gradeBadge.className="grade";
        gradeBadge.textContent=grade;
        gradeCell.append(gradeBadge);
        row.append(gradeCell);
        marksTable.append(row);
      });
      resultCard.classList.add("visible");
    }
    document.getElementById("searchBtn").addEventListener("click",searchStudent);
    searchInput.addEventListener("keydown",event=>{if(event.key==="Enter")searchStudent()});
    document.getElementById("printBtn").addEventListener("click",()=>window.print());
    const fileInput=document.getElementById("fileInput"),dropzone=document.getElementById("dropzone");
    document.getElementById("chooseBtn").addEventListener("click",()=>fileInput.click());
    function handleFile(file){
      if(!file)return;
      if(!/\.(xlsx|xls)$/i.test(file.name)){showToast("Please upload an Excel file (.xlsx or .xls)");return}
      if(typeof XLSX==="undefined"){showToast("Excel library could not load. Check your internet connection.");return}
      const reader=new FileReader();
      reader.onload=async event=>{
        try{
          const workbook=XLSX.read(event.target.result,{type:"array"});
          const sheet=workbook.Sheets[workbook.SheetNames[0]];
          const worksheetRows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:""});
          let imported=parseMarksheetWorksheet(worksheetRows);
          if(!imported.length){
            const objectRows=XLSX.utils.sheet_to_json(sheet,{defval:""});
            imported=findRecords(objectRows);
          }
          if(!imported.length)throw new Error("No valid student rows found");
          await saveData(imported,collegeName);
          showToast(`${records.length} student records imported successfully`);
        }catch(error){showToast(error.message||"Could not read this Excel file")}
      };
      reader.readAsArrayBuffer(file);
    }
    fileInput.addEventListener("change",event=>handleFile(event.target.files[0]));
    dropzone.addEventListener("dragover",event=>{event.preventDefault();dropzone.classList.add("dragging")});
    dropzone.addEventListener("dragleave",()=>dropzone.classList.remove("dragging"));
    dropzone.addEventListener("drop",event=>{event.preventDefault();dropzone.classList.remove("dragging");handleFile(event.dataTransfer.files[0])});
    loadData();

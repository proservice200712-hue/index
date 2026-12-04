;;; DOINDEX 1.1 - reczny rozrys podlogi z ZWCAD do INDEX (POL-SERVICE Expo)
;;; Polecenie DOINDEX: zaznacz caly rozrys (podloga + legenda + opisy), Enter.
;;; Sam Enter = wszystko z przestrzeni modelu.
;;; Program pyta, gdzie zapisac plik <nazwa rysunku>.indexpod - przeciagnij go potem na stoisko w INDEX.
;;; Program NICZEGO nie zmienia w rysunku.
;;; (Plik musi zostac w czystym ASCII - bez polskich znakow.)

(vl-load-com)
(setq dix:VER "1.1")

(defun dix:msg (s) (alert s))

;; ------------------------------------------------------------ drobiazgi
(defun dix:num (v)
  (if (< (abs v) 0.005) (setq v 0.0))
  (rtos v 2 2))

(defun dix:esc (s / i n c out)
  (setq i 1 n (strlen s) out "")
  (while (<= i n)
    (setq c (substr s i 1))
    (cond
      ((= c "\\") (setq out (strcat out "\\\\")))
      ((= c "\"") (setq out (strcat out "\\\"")))
      ((< (ascii c) 32) (setq out (strcat out " ")))
      (T (setq out (strcat out c))))
    (setq i (1+ i)))
  out)

(defun dix:layer-hidden (name / r)
  (setq r (tblsearch "LAYER" name))
  (and r (or (= 1 (logand 1 (cdr (assoc 70 r)))) (< (cdr (assoc 62 r)) 0))))

;; ------------------------------------------------------------ krzywe -> wierzcholki
;; punkty luku z wypuklosci (bulge) od p1 do p2, bez punktu p1
(defun dix:arcpts (p1 p2 b / dx dy d k cx cy r a1 th n i a out)
  (setq dx (- (car p2) (car p1)) dy (- (cadr p2) (cadr p1)) d (sqrt (+ (* dx dx) (* dy dy))))
  (if (or (< d 1e-6) (< (abs b) 1e-6))
    (list p2)
    (progn
      (setq k (/ (- 1.0 (* b b)) (* 4.0 b))
            cx (+ (/ (+ (car p1) (car p2)) 2.0) (* (- dy) k))
            cy (+ (/ (+ (cadr p1) (cadr p2)) 2.0) (* dx k))
            r (distance (list cx cy) (list (car p1) (cadr p1)))
            a1 (angle (list cx cy) (list (car p1) (cadr p1)))
            th (* 4.0 (atan b))
            n (1+ (fix (/ (abs th) (/ pi 36.0))))
            i 1 out nil)
      (while (< i n)
        (setq a (+ a1 (* th (/ i (float n))))
              out (cons (list (+ cx (* r (cos a))) (+ cy (* r (sin a)))) out)
              i (1+ i)))
      (reverse (cons p2 out)))))

;; wierzcholki (x y bulge) polilinii, w WCS
(defun dix:verts (en / d typ flat out p v vd)
  (setq d (entget en) typ (cdr (assoc 0 d))
        flat (if (and (assoc 210 d) (< (caddr (cdr (assoc 210 d))) 0.0)) -1.0 1.0))
  (cond
    ((= typ "LWPOLYLINE")
      (foreach x d
        (cond
          ((= (car x) 10)
            (setq p (trans (list (cadr x) (caddr x) 0.0) en 0) out (cons (list (car p) (cadr p) 0.0) out)))
          ((and (= (car x) 42) out)
            (setq out (cons (list (car (car out)) (cadr (car out)) (* flat (cdr x))) (cdr out)))))))
    ((= typ "POLYLINE")
      (setq v (entnext en))
      (while (and v (= (cdr (assoc 0 (setq vd (entget v)))) "VERTEX"))
        (setq p (trans (cdr (assoc 10 vd)) en 0)
              out (cons (list (car p) (cadr p) (if (assoc 42 vd) (* flat (cdr (assoc 42 vd))) 0.0)) out)
              v (entnext v)))))
  (reverse out))

;; zwraca (zamknieta . punkty) dla obiektu liniowego, albo nil
(defun dix:points (en / d typ vs closed pts i v nxt p1 p2 c r a0 a1 n a cz len)
  (setq d (entget en) typ (cdr (assoc 0 d)))
  (cond
    ((= typ "LINE")
      (setq p1 (cdr (assoc 10 d)) p2 (cdr (assoc 11 d)))
      (cons nil (list (list (car p1) (cadr p1)) (list (car p2) (cadr p2)))))
    ((member typ '("LWPOLYLINE" "POLYLINE"))
      (if (and (= typ "POLYLINE") (/= 0 (logand 80 (cdr (assoc 70 d)))))
        nil
        (progn
          (setq vs (dix:verts en) closed (= 1 (logand 1 (cdr (assoc 70 d)))))
          (if vs
            (progn
              (setq pts (list (list (car (car vs)) (cadr (car vs)))) i 0)
              (while (< i (if closed (length vs) (1- (length vs))))
                (setq v (nth i vs) nxt (nth (rem (1+ i) (length vs)) vs)
                      pts (append pts (dix:arcpts (list (car v) (cadr v)) (list (car nxt) (cadr nxt)) (caddr v)))
                      i (1+ i)))
              (if (and (> (length pts) 2) (equal (car pts) (last pts) 0.5)) (setq closed T))
              (cons closed pts))))))
    ((member typ '("ARC" "CIRCLE"))
      (setq c (cdr (assoc 10 d)) r (cdr (assoc 40 d)) cz (if (caddr c) (caddr c) 0.0))
      (if (= typ "ARC")
        (progn (setq a0 (cdr (assoc 50 d)) a1 (cdr (assoc 51 d))) (if (<= a1 a0) (setq a1 (+ a1 pi pi))))
        (setq a0 0.0 a1 (+ pi pi)))
      (setq n (1+ (fix (/ (- a1 a0) (/ pi 36.0)))) i 0)
      (while (<= i n)
        (setq a (+ a0 (* (- a1 a0) (/ i (float n))))
              p1 (trans (list (+ (car c) (* r (cos a))) (+ (cadr c) (* r (sin a))) cz) en 0)
              pts (cons (list (car p1) (cadr p1)) pts) i (1+ i)))
      (cons (= typ "CIRCLE") (reverse pts)))
    ((member typ '("ELLIPSE" "SPLINE"))
      (setq len (vlax-curve-getDistAtParam en (vlax-curve-getEndParam en)) n 96 i 0)
      (while (<= i n)
        (setq p1 (vlax-curve-getPointAtDist en (* len (min 1.0 (/ i (float n))))))
        (if p1 (setq pts (cons (list (car p1) (cadr p1)) pts)))
        (setq i (1+ i)))
      (cons (vlax-curve-isClosed en) (reverse pts)))))

;; ------------------------------------------------------------ teksty
;; zwraca (cx cy wysokosc tekst warstwa)
(defun dix:text (en / d typ s ins h rot tb lx ly p att w hh)
  (setq d (entget en) typ (cdr (assoc 0 d)) s "" h (cdr (assoc 40 d)))
  (foreach x d (if (= (car x) 3) (setq s (strcat s (cdr x)))))
  (setq s (strcat s (cdr (assoc 1 d))) ins (cdr (assoc 10 d)))
  (if (= typ "TEXT")
    (progn
      (setq rot (if (assoc 50 d) (cdr (assoc 50 d)) 0.0) tb (textbox d))
      (if tb
        (setq lx (/ (+ (car (car tb)) (car (cadr tb))) 2.0) ly (/ (+ (cadr (car tb)) (cadr (cadr tb))) 2.0))
        (setq lx (* 0.35 h (strlen s)) ly (* 0.5 h)))
      (setq p (trans (list (+ (car ins) (- (* lx (cos rot)) (* ly (sin rot))))
                           (+ (cadr ins) (+ (* lx (sin rot)) (* ly (cos rot))))
                           (if (caddr ins) (caddr ins) 0.0))
                     en 0)))
    (progn
      (setq att (if (assoc 71 d) (cdr (assoc 71 d)) 1)
            w (if (assoc 42 d) (cdr (assoc 42 d)) (* 0.7 h (strlen s)))
            hh (if (assoc 43 d) (cdr (assoc 43 d)) h)
            rot (cond ((assoc 11 d) (angle '(0.0 0.0) (list (car (cdr (assoc 11 d))) (cadr (cdr (assoc 11 d))))))
                      ((assoc 50 d) (cdr (assoc 50 d)))
                      (T 0.0))
            lx (nth (rem (1- att) 3) (list (* 0.5 w) 0.0 (* -0.5 w)))
            ly (nth (/ (1- att) 3) (list (* -0.5 hh) 0.0 (* 0.5 hh)))
            p (list (+ (car ins) (- (* lx (cos rot)) (* ly (sin rot))))
                    (+ (cadr ins) (+ (* lx (sin rot)) (* ly (cos rot))))))))
  (list (car p) (cadr p) h s (cdr (assoc 8 d))))

;; podzial na linie MTEXT (\P) i oczyszczenie z prostego formatowania {\...;tekst}
(defun dix:lines (s / out i)
  (while (setq i (vl-string-search "\\P" s))
    (setq out (cons (substr s 1 i) out) s (substr s (+ i 3))))
  (mapcar 'dix:plain (reverse (cons s out))))

(defun dix:plain (s / i j)
  (while (and (setq i (vl-string-search "\\" s)) (setq j (vl-string-search ";" s i)))
    (setq s (strcat (substr s 1 i) (substr s (+ j 2)))))
  (setq s (vl-string-translate "{}" "  " s))
  (vl-string-trim " " s))

;; "A", "B", "A1", "AB2"
(defun dix:label-p (s)
  (and (> (strlen s) 0) (< (strlen s) 5)
       (wcmatch s "[A-Z],[A-Z]#,[A-Z]##,[A-Z][A-Z],[A-Z][A-Z]#")))

;; "x34sht.", "x 7 szt", "34szt.", "7x" -> liczba, inaczej nil
(defun dix:qty (s / u n)
  (setq u (strcase s T))
  (while (vl-string-search " " u) (setq u (vl-string-subst "" " " u)))
  (cond
    ((wcmatch u "x#*") (setq n (atoi (substr u 2))))
    ((wcmatch u "#*szt*,#*sht*,#*pcs*") (setq n (atoi u)))
    ((wcmatch u "#x,##x,###x") (setq n (atoi u))))
  (if (and n (> n 0)) n))

;; ------------------------------------------------------------ geometria kontroli
(defun dix:area (pts / a p q i n)
  (setq a 0.0 i 0 n (length pts))
  (while (< i n)
    (setq p (nth i pts) q (nth (rem (1+ i) n) pts)
          a (+ a (- (* (car p) (cadr q)) (* (car q) (cadr p))))
          i (1+ i)))
  (abs (/ a 2.0)))

(defun dix:inside (pt pts / x y c p q i n)
  (setq x (car pt) y (cadr pt) c nil i 0 n (length pts))
  (while (< i n)
    (setq p (nth i pts) q (nth (rem (1+ i) n) pts))
    (if (and (/= (> (cadr p) y) (> (cadr q) y))
             (< x (+ (car p) (/ (* (- (car q) (car p)) (- y (cadr p))) (- (cadr q) (cadr p))))))
      (setq c (not c)))
    (setq i (1+ i)))
  c)

(defun dix:add (key val lst / a)
  (if (setq a (assoc key lst))
    (subst (cons key (+ val (cdr a))) a lst)
    (append lst (list (cons key val)))))

;; kontrola: litery na podlodze (najwieksza zamknieta polilinia) kontra "xNNszt." w legendzie
(defun dix:check (floor texts / inflo leg qtys t1 lines s tok sp lab q onf decl best bd dd report bad k a)
  (foreach t1 texts
    (setq lines (dix:lines (nth 3 t1)) lab nil q nil)
    (foreach s lines
      (setq sp (vl-string-search " " s))
      (cond
        ((dix:label-p s) (setq lab s))
        ((dix:qty s) (setq q (dix:qty s)))
        ((and sp (dix:label-p (substr s 1 sp)) (dix:qty (substr s (+ sp 2))))
          (setq lab (substr s 1 sp) q (dix:qty (substr s (+ sp 2)))))))
    (if (dix:inside t1 floor)
      (if lab (setq onf (dix:add lab 1 onf)))
      (progn
        (if lab (setq leg (cons (list (car t1) (cadr t1) lab) leg)))
        (if q (setq qtys (cons (list (car t1) (cadr t1) q lab) qtys))))))
  (foreach t1 qtys
    (setq lab (nth 3 t1))
    (if (not lab)
      (progn
        (setq best nil bd nil)
        (foreach a leg
          (setq dd (distance (list (car t1) (cadr t1)) (list (car a) (cadr a))))
          (if (or (not bd) (< dd bd)) (setq bd dd best (nth 2 a))))
        (setq lab best)))
    (if lab (setq decl (dix:add lab (nth 2 t1) decl))))
  (setq report "" bad 0)
  (foreach a (vl-sort onf (function (lambda (x y) (< (car x) (car y)))))
    (setq k (car a) q (cdr (assoc k decl)))
    (setq s (strcat "  " k ": na podlodze " (itoa (cdr a)) " szt."))
    (cond
      ((not q) (setq s (strcat s (if (= (cdr a) 1) "" " (w legendzie brak liczby sztuk)"))))
      ((= q (cdr a)) (setq s (strcat s ", w legendzie x" (itoa q) " - zgadza sie")))
      (T (setq s (strcat s ", w legendzie x" (itoa q) "  <-- NIE ZGADZA SIE") bad (1+ bad))))
    (setq report (strcat report "\n" s)))
  (foreach a decl
    (if (not (assoc (car a) onf))
      (setq report (strcat report "\n  " (car a) ": w legendzie x" (itoa (cdr a)) ", a na podlodze brak  <-- NIE ZGADZA SIE") bad (1+ bad))))
  (list bad report onf))

;; ------------------------------------------------------------ glowne
;; zawsze pyta, gdzie zapisac; okno startuje w folderze rysunku z jego nazwa
(defun dix:out-path (/ def)
  (setq def (if (= (getvar "DWGTITLED") 1)
    (strcat (getvar "DWGPREFIX") (vl-filename-base (getvar "DWGNAME")) ".indexpod")
    "podloga.indexpod"))
  (getfiled "Gdzie zapisac plik dla INDEX" def "indexpod" 1))

(defun dix:run (ss / i en d typ r pts closed segs texts blocks floor fa a path f first s p q dz chk msg)
  (setq i 0 blocks 0 fa 0.0)
  (while (< i (sslength ss))
    (setq en (ssname ss i) d (entget en) typ (cdr (assoc 0 d)) i (1+ i))
    (if (not (or (dix:layer-hidden (cdr (assoc 8 d))) (and (assoc 60 d) (= 1 (cdr (assoc 60 d))))))
      (cond
        ((member typ '("TEXT" "MTEXT")) (setq texts (cons (dix:text en) texts)))
        ((= typ "INSERT") (setq blocks (1+ blocks)))
        (T
          (if (setq r (dix:points en))
            (progn
              (setq closed (car r) pts (cdr r))
              (setq p (car pts))
              (foreach q (cdr pts)
                (setq segs (cons (list (car p) (cadr p) (car q) (cadr q) (cdr (assoc 8 d))) segs) p q))
              (if (and closed (> (length pts) 2) (setq a (dix:area pts)) (> a fa))
                (setq fa a floor pts))))))))
  (cond
    ((not segs) (dix:msg "DOINDEX: w zaznaczeniu nie ma linii ani polilinii.") nil)
    ((not (setq path (dix:out-path))) (princ "\nDOINDEX: przerwano.") nil)
    (T
      (if (not (setq f (open path "w")))
        (progn
          (setq path (getfiled "Nie moge zapisac w tym miejscu - wskaz inne" "podloga.indexpod" "indexpod" 1))
          (if path (setq f (open path "w")))))
      (if (not f)
        (progn (dix:msg "DOINDEX: nie udalo sie zapisac pliku.") nil)
        (progn
          (setq dz (getvar "DIMZIN"))
          (setvar "DIMZIN" 8)
          (write-line (strcat "{\"fmt\":\"indexpod\",\"v\":1,\"app\":\"DOINDEX " dix:VER "\",\"dwg\":\"" (dix:esc (getvar "DWGNAME")) "\",") f)
          (write-line (strcat "\"units\":" (itoa (getvar "INSUNITS")) ",\"blocks\":" (itoa blocks) ",") f)
          (write-line "\"seg\":[" f)
          (setq first T)
          (foreach s (reverse segs)
            (write-line (strcat (if first "" ",") "[" (dix:num (nth 0 s)) "," (dix:num (nth 1 s)) "," (dix:num (nth 2 s)) "," (dix:num (nth 3 s)) ",\"" (dix:esc (nth 4 s)) "\"]") f)
            (setq first nil))
          (write-line "],\"txt\":[" f)
          (setq first T)
          (foreach s (reverse texts)
            (write-line (strcat (if first "" ",") "[" (dix:num (nth 0 s)) "," (dix:num (nth 1 s)) "," (dix:num (nth 2 s)) ",\"" (dix:esc (nth 3 s)) "\",\"" (dix:esc (nth 4 s)) "\"]") f)
            (setq first nil))
          (write-line "]}" f)
          (close f)
          (setvar "DIMZIN" dz)
          (setq msg (strcat "DOINDEX: zapisano plik dla INDEX:\n" path))
          (if (and floor texts)
            (progn
              (setq chk (dix:check floor (reverse texts)))
              (setq msg (strcat msg "\n\nKontrola sztuk:" (cadr chk)))
              (if (> (car chk) 0) (setq msg (strcat msg "\n\nUWAGA: sprawdz rysunek - liczby sie nie zgadzaja."))))
            (setq msg (strcat msg "\n\nNie znalazlem zamknietego obrysu podlogi albo opisow - sztuki sprawdzi INDEX.")))
          (if (> blocks 0) (setq msg (strcat msg "\n\nUwaga: pominieto bloki (" (itoa blocks) ") - elementy w blokach nie sa czytane.")))
          (princ (strcat "\n" msg "\n"))
          (dix:msg (strcat msg "\n\nPrzeciagnij ten plik na stoisko w INDEX."))
          path)))))

(defun dix:all () (ssget "_X" '((410 . "Model") (0 . "LINE,LWPOLYLINE,POLYLINE,ARC,CIRCLE,ELLIPSE,SPLINE,TEXT,MTEXT,INSERT"))))

(defun c:DOINDEX (/ ss)
  (princ "\nDOINDEX: zaznacz caly rozrys (podloga, legenda, opisy) i Enter. Sam Enter = wszystko w modelu.")
  (setq ss (ssget '((0 . "LINE,LWPOLYLINE,POLYLINE,ARC,CIRCLE,ELLIPSE,SPLINE,TEXT,MTEXT,INSERT"))))
  (if (not ss) (setq ss (dix:all)))
  (if ss (dix:run ss) (dix:msg "DOINDEX: rysunek jest pusty."))
  (princ))

(princ (strcat "\nDOINDEX " dix:VER " wczytany. Polecenie: DOINDEX"))
(princ)
